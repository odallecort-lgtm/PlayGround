const $ = (selector) => document.querySelector(selector);
const boardEl = $('#board');
const files = 'abcdefgh';
const pieceNames = { k: 'KING', q: 'QUEEN', r: 'ROOK', b: 'BISHOP', n: 'KNIGHT', p: 'PAWN' };
const pieceLetters = { k: 'K', q: 'Q', r: 'R', b: 'B', n: 'N', p: '' };
const values = { p: 100, n: 320, b: 335, r: 500, q: 900, k: 20000 };
let state, selected = null, legalForSelection = [], lastMove = null, history = [], moveLog = [], captured = { w: [], b: [] };
let flipped = false, mode = 'local', thinking = false, promotionPending = null, startedAt = Date.now(), opNumber = 1, toastTimer;
let repetitions = new Map();

function initialState() {
  const board = Array.from({ length: 8 }, () => Array(8).fill(null));
  const back = ['r','n','b','q','k','b','n','r'];
  for (let c = 0; c < 8; c++) {
    board[0][c] = { type: back[c], color: 'b' }; board[1][c] = { type: 'p', color: 'b' };
    board[6][c] = { type: 'p', color: 'w' }; board[7][c] = { type: back[c], color: 'w' };
  }
  return { board, turn: 'w', rights: { wk: true, wq: true, bk: true, bq: true }, ep: null, halfmove: 0, fullmove: 1 };
}
const other = color => color === 'w' ? 'b' : 'w';
const inside = (r,c) => r >= 0 && r < 8 && c >= 0 && c < 8;
const same = (a,b) => a && b && a.r === b.r && a.c === b.c;
const cloneState = s => ({ ...s, board: s.board.map(row => row.map(p => p && { ...p })), rights: { ...s.rights }, ep: s.ep && { ...s.ep } });

function findKing(board, color) {
  for (let r=0;r<8;r++) for (let c=0;c<8;c++) if (board[r][c]?.type === 'k' && board[r][c].color === color) return {r,c};
  return null;
}
function squareAttacked(board, r, c, by) {
  const pawnSourceRow = r + (by === 'w' ? 1 : -1);
  for (const dc of [-1,1]) if (inside(pawnSourceRow,c+dc) && board[pawnSourceRow][c+dc]?.color === by && board[pawnSourceRow][c+dc]?.type === 'p') return true;
  for (const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) if (inside(r+dr,c+dc) && board[r+dr][c+dc]?.color === by && board[r+dr][c+dc]?.type === 'n') return true;
  for (let dr=-1;dr<=1;dr++) for (let dc=-1;dc<=1;dc++) if ((dr || dc) && inside(r+dr,c+dc) && board[r+dr][c+dc]?.color === by && board[r+dr][c+dc]?.type === 'k') return true;
  for (const [dr,dc,types] of [[-1,0,'rq'],[1,0,'rq'],[0,-1,'rq'],[0,1,'rq'],[-1,-1,'bq'],[-1,1,'bq'],[1,-1,'bq'],[1,1,'bq']]) {
    let rr=r+dr, cc=c+dc;
    while (inside(rr,cc)) { const p=board[rr][cc]; if (p) { if (p.color===by && types.includes(p.type)) return true; break; } rr+=dr; cc+=dc; }
  }
  return false;
}
function inCheck(s, color) { const k=findKing(s.board,color); return !!k && squareAttacked(s.board,k.r,k.c,other(color)); }
function pseudoMoves(s, color, onlyFrom=null) {
  const out=[], b=s.board;
  const add=(r,c,nr,nc,extra={})=>{ if (!inside(nr,nc)) return; const t=b[nr][nc]; if (!t || t.color!==color) out.push({from:{r,c},to:{r:nr,c:nc},...extra}); };
  for(let r=0;r<8;r++) for(let c=0;c<8;c++) {
    const p=b[r][c]; if(!p||p.color!==color||(onlyFrom&&!same(onlyFrom,{r,c}))) continue;
    if(p.type==='p') {
      const d=color==='w'?-1:1, start=color==='w'?6:1, last=color==='w'?0:7, nr=r+d;
      if(inside(nr,c)&&!b[nr][c]) { add(r,c,nr,c,nr===last?{promotion:true}:{}); if(r===start&&!b[nr+d][c]) add(r,c,nr+d,c,{doublePawn:true}); }
      for(const dc of [-1,1]) { const nc=c+dc; if(!inside(nr,nc)) continue; if(b[nr][nc]&&b[nr][nc].color!==color) add(r,c,nr,nc,nr===last?{promotion:true}:{}); else if(s.ep&&s.ep.r===nr&&s.ep.c===nc) add(r,c,nr,nc,{enPassant:true}); }
    } else if(p.type==='n') {
      for(const [dr,dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) add(r,c,r+dr,c+dc);
    } else if(p.type==='k') {
      for(let dr=-1;dr<=1;dr++) for(let dc=-1;dc<=1;dc++) if(dr||dc) add(r,c,r+dr,c+dc);
      const home=color==='w'?7:0, enemy=other(color);
      if(r===home&&c===4&&!inCheck(s,color)) {
        if(s.rights[color+'k']&&!b[home][5]&&!b[home][6]&&b[home][7]?.type==='r'&&b[home][7].color===color&&!squareAttacked(b,home,5,enemy)&&!squareAttacked(b,home,6,enemy)) out.push({from:{r,c},to:{r:home,c:6},castle:'k'});
        if(s.rights[color+'q']&&!b[home][1]&&!b[home][2]&&!b[home][3]&&b[home][0]?.type==='r'&&b[home][0].color===color&&!squareAttacked(b,home,3,enemy)&&!squareAttacked(b,home,2,enemy)) out.push({from:{r,c},to:{r:home,c:2},castle:'q'});
      }
    } else {
      const dirs=p.type==='r'?[[1,0],[-1,0],[0,1],[0,-1]]:p.type==='b'?[[1,1],[1,-1],[-1,1],[-1,-1]]:[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
      for(const [dr,dc] of dirs) { let nr=r+dr,nc=c+dc; while(inside(nr,nc)){ if(!b[nr][nc]) out.push({from:{r,c},to:{r:nr,c:nc}}); else { if(b[nr][nc].color!==color) out.push({from:{r,c},to:{r:nr,c:nc}}); break; } nr+=dr; nc+=dc; } }
    }
  }
  return out;
}
function applyMove(s,m) {
  const n=cloneState(s), b=n.board, p=b[m.from.r][m.from.c], target=b[m.to.r][m.to.c];
  if(p.type==='k') { n.rights[p.color+'k']=false; n.rights[p.color+'q']=false; }
  if(p.type==='r') { if(m.from.r===7&&m.from.c===0)n.rights.wq=false; if(m.from.r===7&&m.from.c===7)n.rights.wk=false; if(m.from.r===0&&m.from.c===0)n.rights.bq=false; if(m.from.r===0&&m.from.c===7)n.rights.bk=false; }
  if(target?.type==='r') { if(m.to.r===7&&m.to.c===0)n.rights.wq=false; if(m.to.r===7&&m.to.c===7)n.rights.wk=false; if(m.to.r===0&&m.to.c===0)n.rights.bq=false; if(m.to.r===0&&m.to.c===7)n.rights.bk=false; }
  if(m.enPassant) b[m.from.r][m.to.c]=null;
  b[m.to.r][m.to.c]={...p,...(m.promotion?{type:m.promotion}: {})}; b[m.from.r][m.from.c]=null;
  if(m.castle) { const row=m.from.r, from=m.castle==='k'?7:0, to=m.castle==='k'?5:3; b[row][to]=b[row][from]; b[row][from]=null; }
  n.ep=m.doublePawn?{r:(m.from.r+m.to.r)/2,c:m.from.c}:null;
  n.halfmove=(p.type==='p'||target||m.enPassant)?0:n.halfmove+1;
  if(s.turn==='b') n.fullmove++;
  n.turn=other(s.turn); return n;
}
function legalMoves(s,color=s.turn,onlyFrom=null) {
  return pseudoMoves(s,color,onlyFrom).filter(m=>s.board[m.to.r][m.to.c]?.type!=='k'&&!inCheck(applyMove(s,m),color));
}
function positionKey(s) { return s.board.map(row=>row.map(p=>p?p.color+p.type:'--').join('')).join('/')+' '+s.turn+' '+Object.entries(s.rights).filter(([,v])=>v).map(([k])=>k).join('')+' '+(s.ep?`${s.ep.r}${s.ep.c}`:'-'); }
function insufficientMaterial(b) {
  const pieces=[];
  for(let r=0;r<8;r++) for(let c=0;c<8;c++) { const p=b[r][c]; if(p&&p.type!=='k') pieces.push({p,r,c}); }
  if(!pieces.length) return true;
  if(pieces.some(x=>['p','r','q'].includes(x.p.type))) return false;
  if(pieces.length===1) return true;
  if(pieces.every(x=>x.p.type==='b')&&pieces.every(x=>(x.r+x.c)%2===(pieces[0].r+pieces[0].c)%2)) return true;
  return false;
}
function result(s) {
  const moves=legalMoves(s), check=inCheck(s,s.turn);
  if(!moves.length) return check?{over:true,winner:other(s.turn),reason:'CHECKMATE'}:{over:true,winner:null,reason:'STALEMATE'};
  if(s.halfmove>=100) return {over:true,winner:null,reason:'50-MOVE DRAW'};
  if((repetitions.get(positionKey(s))||0)>=3) return {over:true,winner:null,reason:'THREEFOLD DRAW'};
  if(insufficientMaterial(s.board)) return {over:true,winner:null,reason:'DRAW — INSUFFICIENT FORCE'};
  return {over:false,check};
}
function coord(pos) { return files[pos.c]+(8-pos.r); }
function notation(before,m,after) {
  const p=before.board[m.from.r][m.from.c], target=before.board[m.to.r][m.to.c], capture=!!target||m.enPassant;
  if(m.castle) return (m.castle==='k'?'O-O':'O-O-O')+(inCheck(after,after.turn)?(legalMoves(after).length?' +':'#'):'');
  let text=pieceLetters[p.type];
  if(p.type==='p'&&capture) text=files[m.from.c];
  if(capture) text+='x'; text+=coord(m.to);
  if(m.promotion) text+='='+pieceLetters[m.promotion];
  if(inCheck(after,after.turn)) text+=legalMoves(after).length?'+':'#';
  return text;
}

function spriteSvg(type,color) {
  const blue=color==='w', base=blue?'#668cad':'#b96253', shade=blue?'#3e5e79':'#804239', light=blue?'#a6c2d4':'#e19879';
  const skin=blue?'#dfbd8e':'#dcb28e', dark='#252b27', metal=blue?'#d0d5c7':'#ddd0b6';
  const rect=(x,y,w,h,fill)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
  let s=rect(2,18,12,1,'#18211e')+rect(4,17,8,2,dark)+rect(5,13,6,5,base)+rect(3,14,2,3,shade)+rect(11,14,2,3,shade)+rect(6,11,4,3,skin)+rect(5,7,6,4,skin)+rect(4,5,8,3,base)+rect(5,4,6,2,shade)+rect(6,7,4,1,dark)+rect(7,7,2,1,metal)+rect(6,13,4,1,light)+rect(7,14,2,2,shade);
  if(type==='p') s+=rect(3,4,10,2,base)+rect(5,3,6,1,shade);
  if(type==='n') s+=rect(3,3,8,2,base)+rect(2,4,2,2,shade)+rect(10,4,3,2,shade)+rect(11,7,2,1,metal)+rect(5,2,6,1,light);
  if(type==='b') s+=rect(3,3,10,2,base)+rect(5,2,6,1,shade)+rect(6,1,4,2,metal)+rect(7,0,2,2,light)+rect(12,9,2,3,shade);
  if(type==='r') s+=rect(3,2,10,3,base)+rect(4,1,2,2,light)+rect(7,1,2,2,light)+rect(10,1,2,2,light)+rect(2,11,2,5,metal)+rect(12,11,2,5,metal);
  if(type==='q') s+=rect(3,2,10,3,base)+rect(3,1,2,2,metal)+rect(7,0,2,3,light)+rect(11,1,2,2,metal)+rect(2,10,2,3,light)+rect(12,10,2,3,light);
  if(type==='k') s+=rect(3,2,10,3,base)+rect(4,1,8,2,shade)+rect(7,0,2,3,metal)+rect(5,2,2,1,light)+rect(9,2,2,1,light)+rect(2,12,2,4,metal)+rect(12,12,2,4,metal);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 20" shape-rendering="crispEdges">${rect(1,19,14,1,'#111a17')}${s}</svg>`;
}
const sprites={};
for(const color of ['w','b']) for(const type of Object.keys(pieceNames)) sprites[color+type]='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(spriteSvg(type,color));
function coordForDisplay(r,c) { return flipped?{r:7-r,c:7-c}:{r,c}; }
function setTurnLabels() {
  const name=state.turn==='w'?'BLUE':'RED';
  $('#turn-color').className='turn-swatch '+(state.turn==='w'?'blue-swatch':'red-swatch');
  $('#turn-title').textContent=name+' TO MOVE';
  $('#status-detail').textContent=thinking?'The opposing force is assessing the field…':inCheck(state,state.turn)?'Commander under fire. Move your king or neutralize the threat.':state.turn==='w'?'Your move, commander. Plan your next advance.':mode==='cpu'?'The opposing force is preparing its next move.':'Red command is on the move.';
  $('#black-combatant').classList.toggle('active-combatant',state.turn==='b');
  $('#white-combatant').classList.toggle('active-combatant',state.turn==='w');
  $('#status-tag').className='status-tag'+(inCheck(state,state.turn)?' warning':'');
  $('#status-tag').innerHTML=inCheck(state,state.turn)?'<i></i> UNDER FIRE':'<i></i> IN PROGRESS';
}
function renderBoard() {
  boardEl.innerHTML='';
  const checkKing=inCheck(state,state.turn)?findKing(state.board,state.turn):null;
  for(let dr=0;dr<8;dr++) for(let dc=0;dc<8;dc++) {
    const pos=coordForDisplay(dr,dc), p=state.board[pos.r][pos.c], sq=document.createElement('div');
    sq.className='square '+((pos.r+pos.c)%2===0?'light':'dark'); sq.setAttribute('role','gridcell');
    sq.setAttribute('aria-label',`${coord(pos)}${p?`, ${p.color==='w'?'blue':'red'} ${pieceNames[p.type].toLowerCase()}`:''}`);
    sq.dataset.r=pos.r; sq.dataset.c=pos.c;
    if(lastMove&&(same(lastMove.from,pos)||same(lastMove.to,pos))) sq.classList.add('last-move');
    if(selected&&same(selected,pos)) sq.classList.add('selected');
    if(legalForSelection.some(m=>same(m.to,pos))) sq.classList.add('legal');
    if(legalForSelection.some(m=>same(m.to,pos))&&p) sq.classList.add('has-piece');
    if(checkKing&&same(checkKing,pos)) sq.classList.add('in-check');
    if(p){const img=document.createElement('img');img.className='piece';img.src=sprites[p.color+p.type];img.alt=`${p.color==='w'?'Blue':'Red'} ${pieceNames[p.type].toLowerCase()}`;sq.append(img);}
    sq.addEventListener('click',()=>onSquareClick(pos)); boardEl.append(sq);
  }
  $('#rank-labels').innerHTML=Array.from({length:8},(_,r)=>`<span>${flipped?r+1:8-r}</span>`).join('');
  $('#file-labels').innerHTML=Array.from({length:8},(_,c)=>`<span>${files[flipped?7-c:c]}</span>`).join('');
  setTurnLabels();
}
function renderHistory() {
  const list=$('#move-list');
  if(!moveLog.length) list.innerHTML='<div class="empty-log"><span class="empty-symbol">⌁</span><span>NO MOVEMENTS LOGGED</span><small>Awaiting first command…</small></div>';
  else {
    list.innerHTML='';
    for(let i=0;i<moveLog.length;i+=2){
      const row=document.createElement('div');row.className='move-row';
      const n=document.createElement('span');n.className='move-number';n.textContent=String(Math.floor(i/2)+1).padStart(2,'0')+'.';row.append(n);
      for(let j=0;j<2;j++){const cell=document.createElement('span');cell.className='move-cell'+(i+j===moveLog.length-1?' latest':'');cell.textContent=moveLog[i+j]||'—';row.append(cell);}
      list.append(row);
    }
    list.scrollTop=list.scrollHeight;
  }
  $('#move-count').textContent=String(moveLog.length).padStart(2,'0')+' MOVES';
  $('#undo-button').disabled=!history.length||thinking;
  const pieces={p:'●',n:'♞',b:'♝',r:'♜',q:'♛',k:'♚'};
  $('#black-captured').innerHTML=captured.b.map(t=>`<img class="captured-piece" src="${sprites['b'+t]}" title="Red ${pieceNames[t].toLowerCase()} captured" alt="">`).join('');
  $('#white-captured').innerHTML=captured.w.map(t=>`<img class="captured-piece" src="${sprites['w'+t]}" title="Blue ${pieceNames[t].toLowerCase()} captured" alt="">`).join('');
}
function render() { renderBoard(); renderHistory(); updateEndState(); }
function updateEndState() {
  const res=result(state), tag=$('#status-tag');
  if(res.over){
    const winner=res.winner==='w'?'BLUE COMMAND':res.winner==='b'?'RED COMMAND':null;
    $('#turn-title').textContent=winner?winner+' WINS':'OPERATION DRAW';
    $('#status-detail').textContent=winner?(res.reason==='CHECKMATE'?'Enemy command neutralized. Checkmate.':'The engagement is decided.'):res.reason+'.';
    $('#turn-color').className='turn-swatch '+(res.winner==='b'?'red-swatch':'blue-swatch');
    tag.className='status-tag over';tag.innerHTML='<i></i> '+res.reason;
    $('#board-message').textContent=winner?winner+' — '+res.reason:'ENGAGEMENT COMPLETE — '+res.reason;
  } else {
    $('#board-message').textContent=thinking?'OPPOSING FORCE IS THINKING…':inCheck(state,state.turn)?'COMMANDER UNDER FIRE — RESPOND IMMEDIATELY':'SELECT A UNIT TO VIEW AVAILABLE MOVES';
  }
  boardEl.classList.toggle('board-locked',res.over||thinking);
}
function showToast(message) {
  const t=$('#toast');t.textContent=message;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),2100);
}
function chooseMove(m, promotionChoice=null) {
  const before=state, mover=before.board[m.from.r][m.from.c], victim=m.enPassant?before.board[m.from.r][m.to.c]:before.board[m.to.r][m.to.c];
  if(m.promotion) m={...m,promotion:promotionChoice||'q'};
  history.push({state:cloneState(state),logLength:moveLog.length,lastMove:lastMove&&{from:{...lastMove.from},to:{...lastMove.to}},captured:{w:[...captured.w],b:[...captured.b]}});
  state=applyMove(state,m);
  if(victim) captured[victim.color].push(victim.type);
  moveLog.push(notation(before,m,state)); lastMove={from:{...m.from},to:{...m.to}};
  selected=null;legalForSelection=[];
  const key=positionKey(state);repetitions.set(key,(repetitions.get(key)||0)+1);
  const res=result(state);
  if(res.over){
    $('#board-message').textContent=res.winner?`${res.winner==='w'?'BLUE':'RED'} COMMAND — ${res.reason}`:'ENGAGEMENT COMPLETE — '+res.reason;
    if(res.winner) showToast(`${res.winner==='w'?'BLUE COMMAND':'RED COMMAND'} VICTORY — ${res.reason}`);
  } else if(res.check) showToast('CHECK — COMMANDER UNDER FIRE');
  render();
  if(mode==='cpu'&&state.turn==='b'&&!res.over) { thinking=true;render();setTimeout(makeComputerMove,180); }
}
function onSquareClick(pos) {
  if(thinking||result(state).over||promotionPending||(mode==='cpu'&&state.turn==='b')) return;
  const p=state.board[pos.r][pos.c];
  if(selected) {
    const options=legalForSelection.filter(m=>same(m.to,pos));
    if(options.length) {
      const move=options[0];
      if(move.promotion) { promotionPending=move;showPromotion();return; }
      chooseMove(move);return;
    }
    if(same(selected,pos)){selected=null;legalForSelection=[];renderBoard();return;}
  }
  if(p&&p.color===state.turn) { selected=pos;legalForSelection=legalMoves(state,state.turn,pos); }
  else { selected=null;legalForSelection=[]; }
  renderBoard();
}
function showPromotion() {
  const color=state.turn, opts=['q','r','b','n'];
  $('#promotion-options').innerHTML=opts.map(type=>`<button data-piece="${type}"><img src="${sprites[color+type]}" alt=""><span>${pieceNames[type]}</span></button>`).join('');
  $('#promotion-options').querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>{
    const move=promotionPending;promotionPending=null;$('#promotion-modal').classList.add('hidden');chooseMove(move,button.dataset.piece);
  }));
  $('#promotion-modal').classList.remove('hidden');
}
function evaluate(s) {
  let score=0;
  for(let r=0;r<8;r++) for(let c=0;c<8;c++) {
    const p=s.board[r][c];if(!p) continue;
    let v=values[p.type];
    const center=3.5-(Math.abs(3.5-r)+Math.abs(3.5-c))/2;
    if(p.type==='n'||p.type==='b') v+=center*9;
    if(p.type==='p') v+=(p.color==='w'?(6-r):(r-1))*6+center*2;
    if(p.type==='k'&&s.fullmove<18) v-=center*5;
    score+=(p.color==='w'?v:-v);
  }
  return score;
}
function orderMoves(s,moves) {
  return moves.sort((a,b)=>{
    const score=m=>{const target=m.enPassant?{type:'p'}:s.board[m.to.r][m.to.c];return (target?10*values[target.type]-values[s.board[m.from.r][m.from.c].type]:0)+(m.promotion?values[m.promotion]:0);};
    return score(b)-score(a);
  });
}
function minimax(s,depth,alpha,beta,maximizing) {
  const legal=legalMoves(s);
  if(!legal.length) return inCheck(s,s.turn)?(s.turn==='w'?-100000-depth:100000+depth):0;
  if(depth===0) return evaluate(s);
  const moves=orderMoves(s,legal);
  if(maximizing){let best=-Infinity;for(const m of moves){best=Math.max(best,minimax(applyMove(s,m),depth-1,alpha,beta,false));alpha=Math.max(alpha,best);if(beta<=alpha)break;}return best;}
  let best=Infinity;for(const m of moves){best=Math.min(best,minimax(applyMove(s,m),depth-1,alpha,beta,true));beta=Math.min(beta,best);if(beta<=alpha)break;}return best;
}
function bestComputerMove(s,depth=2) {
  const moves=orderMoves(s,legalMoves(s));let best=-Infinity, choices=[];
  for(const m of moves){const score=minimax(applyMove(s,m),depth-1,-Infinity,Infinity,true);if(score>best){best=score;choices=[m];}else if(score===best)choices.push(m);}
  return choices[Math.floor(Math.random()*choices.length)]||null;
}
function makeComputerMove() {
  if(mode!=='cpu'||state.turn!=='b') {thinking=false;render();return;}
  const move=bestComputerMove(state,2);thinking=false;
  if(move) chooseMove(move,move.promotion?'q':null);
  else render();
}
function undoMove() {
  if(!history.length||thinking)return;
  let count=mode==='cpu'&&moveLog.length>=2?2:1;
  while(count--&&history.length){const snap=history.pop();state=snap.state;moveLog=moveLog.slice(0,snap.logLength);lastMove=snap.lastMove;captured=snap.captured;}
  repetitions=new Map();repetitions.set(positionKey(state),1);
  selected=null;legalForSelection=[];promotionPending=null;$('#promotion-modal').classList.add('hidden');render();showToast('LAST COMMAND WITHDRAWN');
}
function newGame() {
  if(thinking) thinking=false;
  state=initialState();selected=null;legalForSelection=[];lastMove=null;history=[];moveLog=[];captured={w:[],b:[]};promotionPending=null;
  repetitions=new Map([[positionKey(state),1]]);startedAt=Date.now();$('#promotion-modal').classList.add('hidden');
  $('#board-message').textContent='SELECT A UNIT TO VIEW AVAILABLE MOVES';render();showToast('NEW OPERATION DEPLOYED');
}
function showHint() {
  if(thinking||result(state).over)return;
  if(mode==='cpu'&&state.turn==='b'){showToast('RED COMMAND IS ALREADY ON THE MOVE');return;}
  const move=bestComputerMove(state,2);if(!move){showToast('NO AVAILABLE COMMANDS');return;}
  selected=move.from;legalForSelection=legalMoves(state,state.turn,move.from);lastMoveHint=move;
  renderBoard();
  const from=coord(move.from),to=coord(move.to);
  boardEl.querySelectorAll('.square').forEach(sq=>{const p={r:+sq.dataset.r,c:+sq.dataset.c};if(same(p,move.from)||same(p,move.to))sq.classList.add('hint-square');});
  showToast(`RECON SUGGESTS ${pieceNames[state.board[move.from.r][move.from.c].type]} ${from} → ${to}`);
  setTimeout(()=>{if(lastMoveHint===move){lastMoveHint=null;renderBoard();}},2200);
}
$('#mode-button').addEventListener('click',()=>$('#mode-menu').classList.toggle('hidden'));
$('#mode-menu').querySelectorAll('button').forEach(button=>button.addEventListener('click',()=>{
  mode=button.dataset.mode;$('#mode-label').textContent=mode==='cpu'?'SOLO OPERATION':'LOCAL MATCH';
  $('#white-role').textContent=mode==='cpu'?'YOUR FORCES':'YOUR FORCES';$('#black-role').textContent=mode==='cpu'?'COMPUTER OPPONENT':'OPPOSING FORCE';
  $('#mode-menu').classList.add('hidden');opNumber++;$('#match-id').textContent='OPERATION '+String(opNumber).padStart(3,'0');newGame();
}));
document.addEventListener('click',e=>{if(!e.target.closest('.match-controls'))$('#mode-menu').classList.add('hidden');});
$('#flip-button').addEventListener('click',()=>{flipped=!flipped;renderBoard();});
$('#new-game').addEventListener('click',()=>{opNumber++;$('#match-id').textContent='OPERATION '+String(opNumber).padStart(3,'0');newGame();});
$('#undo-button').addEventListener('click',undoMove);
$('#hint-button').addEventListener('click',showHint);
$('#rules-button').addEventListener('click',()=>$('#rules-modal').classList.remove('hidden'));
$('#close-rules').addEventListener('click',()=>$('#rules-modal').classList.add('hidden'));
$('#rules-dismiss').addEventListener('click',()=>$('#rules-modal').classList.add('hidden'));
$('#rules-modal').addEventListener('click',e=>{if(e.target===$('#rules-modal'))$('#rules-modal').classList.add('hidden');});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){ $('#rules-modal').classList.add('hidden');$('#promotion-modal').classList.add('hidden');promotionPending=null; }});
setInterval(()=>{const seconds=Math.floor((Date.now()-startedAt)/1000);$('#elapsed').textContent=String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');},1000);
state=initialState();repetitions=new Map([[positionKey(state),1]]);render();
