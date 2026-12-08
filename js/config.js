// Shared game configuration
export const GRID = 36
export const HALF = GRID / 2
export const TILE_Y = 0.02
export const DAY_SECONDS = 54
export const START_MONEY = 75000
export const START_YEAR = 2000
export const CITY_NAME = "Willmott's Bay"
export const SAVE_KEY = 'simcity2000.save.v1'

export const COLORS = {
  res: 0x58c96b,
  com: 0x3fa9f5,
  ind: 0xf2b632,
  park: 0x54b95c,
  road: 0x424951,
  sand: 0xe4d2a2,
  rock: 0x8c7b63,
  grass: 0x7cbb59,
  glass: 0x9fc6dc,
  glow: 0xffb45e
}

export const ZONES = {
  res: {
    key: 'res',
    name: 'Residential',
    short: 'R',
    color: 0x58c96b,
    css: '#58c96b',
    cost: 120,
    desc: 'Homes for your citizens. Needs a road, power and water to grow.'
  },
  com: {
    key: 'com',
    name: 'Commercial',
    short: 'C',
    color: 0x3fa9f5,
    css: '#3fa9f5',
    cost: 160,
    desc: 'Shops and offices that create jobs and tax income.'
  },
  ind: {
    key: 'ind',
    name: 'Industrial',
    short: 'I',
    color: 0xf2b632,
    css: '#f2b632',
    cost: 200,
    desc: 'Factories and warehouses. Provides jobs, but creates pollution.'
  }
}

export const TOOLS = {
  inspect: {
    id: 'inspect',
    name: 'Inspect',
    icon: 'cursor',
    key: '1',
    cost: 0,
    group: 'tools',
    desc: 'Click a tile to inspect it. Drag to pan the camera.'
  },
  road: {
    id: 'road',
    name: 'Road',
    icon: 'road',
    key: '2',
    cost: 40,
    group: 'tools',
    desc: 'Lay asphalt. Every developed tile needs road access within two tiles.'
  },
  residential: {
    id: 'residential',
    zone: 'res',
    name: 'Residential',
    icon: 'home',
    key: '3',
    cost: ZONES.res.cost,
    group: 'zones',
    desc: ZONES.res.desc
  },
  commercial: {
    id: 'commercial',
    zone: 'com',
    name: 'Commercial',
    icon: 'shop',
    key: '4',
    cost: ZONES.com.cost,
    group: 'zones',
    desc: ZONES.com.desc
  },
  industrial: {
    id: 'industrial',
    zone: 'ind',
    name: 'Industrial',
    icon: 'factory',
    key: '5',
    cost: ZONES.ind.cost,
    group: 'zones',
    desc: ZONES.ind.desc
  },
  park: {
    id: 'park',
    name: 'Park',
    icon: 'tree',
    key: '6',
    cost: 320,
    group: 'services',
    radius: 3,
    desc: 'A green pocket park. Raises nearby land value and happiness.'
  },
  school: {
    id: 'school',
    name: 'School',
    icon: 'school',
    key: '7',
    cost: 2400,
    group: 'services',
    radius: 7,
    desc: 'Educates the neighbourhood and boosts land value within 7 tiles.'
  },
  police: {
    id: 'police',
    name: 'Police station',
    icon: 'shield',
    key: 'P',
    cost: 1600,
    group: 'services',
    radius: 8,
    desc: 'Keeps neighbourhoods safe and improves approval within 8 tiles.'
  },
  fire: {
    id: 'fire',
    name: 'Fire station',
    icon: 'flame',
    key: 'F',
    cost: 1900,
    group: 'services',
    radius: 8,
    desc: 'Protects nearby blocks from fires and lowers the chance of a blaze.'
  },
  hospital: {
    id: 'hospital',
    name: 'Hospital',
    icon: 'hospital',
    key: 'Y',
    cost: 3200,
    group: 'services',
    radius: 10,
    desc: 'Provides healthcare within 10 tiles. Healthy cities grow faster.'
  },
  power: {
    id: 'power',
    name: 'Power plant',
    icon: 'power',
    key: '8',
    cost: 6500,
    group: 'utilities',
    radius: 12,
    desc: 'Supplies up to 90 buildings within 12 tiles. Keep the grid running.'
  },
  water: {
    id: 'water',
    name: 'Water tower',
    icon: 'water',
    key: '9',
    cost: 2600,
    group: 'utilities',
    radius: 11,
    desc: 'Supplies up to 110 buildings within 11 tiles.'
  },
  bulldoze: {
    id: 'bulldoze',
    name: 'Bulldoze',
    icon: 'bulldoze',
    key: '0',
    cost: 0,
    group: 'tools',
    desc: 'Demolish roads, zones and buildings. Removes up to 25% of the build cost.'
  }
}

export const TOOL_ORDER = [
  'inspect', 'road', 'residential', 'commercial', 'industrial',
  'park', 'school', 'police', 'fire', 'hospital',
  'power', 'water', 'bulldoze'
]

export const SERVICE_RADII = {
  power: 12,
  water: 11,
  school: 7,
  police: 8,
  fire: 8,
  hospital: 10,
  park: 3
}

export const FUNDING = {
  roads: {
    name: 'Roads',
    desc: 'Maintenance keeps traffic moving and streets looking sharp.'
  },
  parks: {
    name: 'Parks & rec',
    desc: 'Staff and upkeep for every park in the city.'
  },
  education: {
    name: 'Education',
    desc: 'Teachers, books and school programs raise land value.'
  },
  safety: {
    name: 'Safety',
    desc: 'Police and fire staffing. Low funding shrinks their reach.'
  },
  health: {
    name: 'Health',
    desc: 'Hospital staffing and clinics for a healthier city.'
  },
  utilities: {
    name: 'Utilities',
    desc: 'Power and water maintenance. Low funding cuts capacity.'
  }
}

export const FUNDING_DEFAULT = {
  roads: 100,
  parks: 100,
  education: 100,
  safety: 100,
  health: 100,
  utilities: 100
}

export const CAPACITY = {
  power: 90,
  water: 110
}

export const MILESTONES = [
  { pop: 60, reward: 2500, title: 'Village', blurb: 'Your first neighbourhood is on the map.' },
  { pop: 150, reward: 6000, title: 'Small Town', blurb: 'Word is spreading about Willmott\'s Bay.' },
  { pop: 350, reward: 12000, title: 'Boom Town', blurb: 'Cranes are appearing on every block.' },
  { pop: 750, reward: 24000, title: 'City', blurb: 'A real skyline is taking shape.' },
  { pop: 1500, reward: 50000, title: 'Metropolis', blurb: 'Willmott\'s Bay has become a destination.' },
  { pop: 2600, reward: 90000, title: 'Megacity', blurb: 'The bay is now a beacon of the new century.' }
]

export const BUILDING_LABELS = {
  res: 'Residence',
  com: 'Business',
  ind: 'Industry',
  park: 'Park',
  school: 'School',
  police: 'Police station',
  fire: 'Fire station',
  hospital: 'Hospital',
  power: 'Power plant',
  water: 'Water tower'
}

export function money(n, signed = false) {
  const v = Math.round(n)
  const s = Math.abs(v).toLocaleString('en-US')
  if (signed) return `${v < 0 ? '−' : '+'}$${s}`
  return `${v < 0 ? '−' : ''}$${s}`
}

export function clamp(v, a, b) {
  return Math.max(a, Math.min(b, v))
}

export function lerp(a, b, t) {
  return a + (b - a) * t
}

export function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}
