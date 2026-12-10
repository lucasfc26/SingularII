/** Institutional identity shown in the header and footer. */
export const INSTITUTION = {
  name: 'Universidade Federal do Ceará',
  shortName: 'UFC',
  sector: 'Setor de Física',
  url: 'https://fisica.ufc.br/pos',
  urlLabel: 'fisica.ufc.br/pos',
  city: 'Fortaleza',
  state: 'CE',
  country: 'Brasil',
} as const;

/** Institutions the portal belongs to (logos in the footer, files in public/logos). */
export const INSTITUTION_LOGOS = [
  { name: 'Departamento de Física da UFC', href: 'https://fisica.ufc.br', src: '/logos/fisica-ufc.png', width: 101, height: 72 },
  { name: 'Universidade Federal do Ceará (UFC)', href: 'https://www.ufc.br', src: '/logos/ufc.webp', width: 138, height: 240 },
  { name: 'Universidade Estadual do Ceará (UECE)', href: 'https://www.uece.br', src: '/logos/uece.webp', width: 210, height: 240 },
] as const;
