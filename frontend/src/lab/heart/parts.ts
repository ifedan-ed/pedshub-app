import type { LesionFeature } from './types'

/*
 * Full names for the parts a learner can tap. These are names only: what a
 * part carries (blood, saturation, pressure) and any note come from the
 * lesion file, never from here.
 */

export const CHAMBER_TITLES: Readonly<Record<string, string>> = {
  RA: 'Right atrium', RV: 'Right ventricle', LA: 'Left atrium', LV: 'Left ventricle',
}

/** By the label a vessel's numbers are printed against (figures/README.md, "Labels"). */
export const VESSEL_TITLES: Readonly<Record<string, string>> = {
  SVC: 'Superior vena cava', IVC: 'Inferior vena cava', PA: 'Pulmonary arteries', Ao: 'Aorta',
  DAo: 'Descending aorta', PVs: 'Pulmonary veins',
  IVC_low: 'Inferior vena cava below the liver', UV: 'Umbilical vein', DV: 'Ductus venosus', UA: 'Umbilical arteries',
}

const ASD_TYPES: Record<string, string> = {
  secundum: 'Secundum atrial septal defect', primum: 'Primum atrial septal defect',
  sinus_venosus: 'Sinus venosus defect', pfo: 'Patent foramen ovale', fo: 'Foramen ovale',
}
const VSD_TYPES: Record<string, string> = {
  perimembranous: 'Perimembranous ventricular septal defect', outlet: 'Outlet ventricular septal defect',
  inlet: 'Inlet ventricular septal defect', muscular: 'Muscular ventricular septal defect',
}
/** Obstruction sites, as a phrase that reads after "stenosis" or "atresia". */
const SITES: Record<string, [string, string]> = {
  pulmonary: ['Pulmonary valve stenosis', 'Pulmonary atresia'],
  subpulmonary: ['Subpulmonary stenosis', 'Subpulmonary atresia'],
  aortic: ['Aortic valve stenosis', 'Aortic atresia'],
  subaortic: ['Subaortic stenosis', 'Subaortic atresia'],
  tricuspid: ['Tricuspid stenosis', 'Tricuspid atresia'],
  mitral: ['Mitral stenosis', 'Mitral atresia'],
  RPA: ['Right pulmonary artery stenosis', 'Right pulmonary artery atresia'],
  LPA: ['Left pulmonary artery stenosis', 'Left pulmonary artery atresia'],
  coarctation: ['Coarctation of the aorta', 'Aortic arch atresia'],
}
/** Vessels and chambers as the object of "small", "divided", "reversed flow in". */
const OF: Record<string, string> = {
  ...CHAMBER_TITLES, ...VESSEL_TITLES,
  SVC_up: 'Superior vena cava', SVC_low: 'Superior vena cava at the atrium', MPA: 'Pulmonary trunk',
  RPA: 'Right pulmonary artery', LPA: 'Left pulmonary artery', AAo: 'Ascending aorta', arch: 'Aortic arch',
}
const ofName = (of: unknown) => (typeof of === 'string' ? OF[of] || of : 'vessel')
const lower = (s: string) => s.charAt(0).toLowerCase() + s.slice(1)

const HYPERTROPHY: Record<string, string> = {
  RV: 'Right ventricular hypertrophy', LV: 'Left ventricular hypertrophy',
}

const SIMPLE: Record<string, string> = {
  avsd: 'Atrioventricular septal defect', tga: 'Transposition of the great arteries',
  truncus: 'Common arterial trunk', override: 'Overriding aorta', fetal: 'Placenta and umbilical vessels',
  tapvr: 'Total anomalous pulmonary venous connection', azygos_continuation: 'Interrupted IVC with azygos continuation',
  norwood: 'Norwood operation', bt_shunt: 'Blalock–Taussig–Thomas shunt', central_shunt: 'Central shunt',
  sano: 'Sano shunt (RV to pulmonary artery conduit)', pa_band: 'Pulmonary artery band', glenn: 'Bidirectional Glenn',
  fontan: 'Fontan (extracardiac conduit)', arterial_switch: 'Arterial switch', rastelli: 'Rastelli operation',
  rvot_patch: 'Right ventricular outflow patch', rvot_stent: 'Right ventricular outflow stent',
  prosthetic_valve: 'Replacement valve', root_graft: 'Root replacement graft', ebstein: 'Ebstein anomaly',
  atrial_switch: 'Atrial switch (baffle)', truncus_repair: 'Truncus repair (RV to pulmonary artery conduit)',
  suture: 'Suture line',
}

/** The name of a feature as a learner would look it up; `fetal` for a heart before birth. */
export function featureTitle(ft: LesionFeature, fetal = false): string {
  const p = ft as Record<string, unknown>
  switch (ft.kind) {
    case 'asd': {
      if (p.created === 'septostomy') return 'Balloon atrial septostomy'
      if (p.created === 'septectomy') return 'Atrial septectomy'
      const base = ASD_TYPES[(p.type as string) || 'secundum'] || 'Atrial septal defect'
      return closed(base, p.closure)
    }
    case 'vsd': return closed(VSD_TYPES[(p.type as string) || 'perimembranous'] || 'Ventricular septal defect', p.closure)
    case 'pda': {
      if (p.stent) return 'Ductal stent'
      if (p.closure === 'ligation') return 'Ligated ductus arteriosus'
      if (p.closure === 'device') return 'Ductus arteriosus closed with a device'
      // Before birth an open duct is normal, not a defect.
      return fetal ? 'Ductus arteriosus' : 'Patent ductus arteriosus'
    }
    case 'stenosis':
    case 'atresia': {
      const at = p.at
      const i = ft.kind === 'stenosis' ? 0 : 1
      return typeof at === 'string' && SITES[at] ? SITES[at][i] : ft.kind === 'stenosis' ? 'Stenosis' : 'Atresia'
    }
    case 'hypoplasia': return `Small ${lower(ofName(p.of))}`
    case 'hypertrophy': return HYPERTROPHY[(p.of as string) ?? 'RV'] || `${ofName(p.of)} hypertrophy`
    case 'divide': return `Divided ${lower(ofName(p.of))}`
    case 'retrograde': return `Reversed flow in the ${lower(ofName(p.of))}`
    case 'prosthetic_valve': return p.at === 'aortic' ? 'Replacement aortic valve' : p.at === 'pulmonary' || p.at === undefined ? 'Replacement pulmonary valve' : 'Replacement valve'
    case 'root_graft': return p.at === 'aortic' ? 'Aortic root graft' : 'Pulmonary root graft'
    case 'vessel': return typeof p.name === 'string' ? p.name : 'Vessel'
    default: return SIMPLE[ft.kind] || ft.kind
  }
}

function closed(base: string, closure: unknown): string {
  if (closure === 'patch') return `${base}, closed with a patch`
  if (closure === 'device') return `${base}, closed with a device`
  return base
}
