import type { Level } from '@/types';

/** Default difficulty levels — admins can rename, recolor, add or remove them. */
export const levels: Level[] = [
  { id: 'lvl-medio', slug: 'ensino-medio', name: 'Ensino médio', color: '#22C55E', description: 'Acessível para estudantes do ensino médio e público geral.', position: 1 },
  { id: 'lvl-graduacao', slug: 'graduacao', name: 'Graduação', color: '#EAB308', description: 'Pressupõe cálculo e física básica de nível universitário.', position: 2 },
  { id: 'lvl-pos', slug: 'pos-graduacao', name: 'Pós-graduação', color: '#EF4444', description: 'Conteúdo avançado, voltado a pesquisadores e pós-graduandos.', position: 3 },
];
