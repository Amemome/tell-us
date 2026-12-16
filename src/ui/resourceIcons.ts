import type { ResourceId } from '../sim/state';

/** Canonical Korean labels for all 16 resources (6 basic raw + 10 refined/phase) */
export const RESOURCE_LABELS: Record<ResourceId, string> = {
  'interstellar-hydrogen': '성간 수소',
  'structural-ore': '구조 금속 원광',
  'silicate-rare-earth': '규산 · 희토류',
  'nebula-plasma': '성운 플라즈마',
  'degenerate-nuclei': '축퇴 중성자핵',
  'metric-residue': '특이 시공 잔류물',
  structuralAlloy: '구조 합금',
  enrichedFuel: '농축 핵연료',
  superconductor: '극저온 초전도체',
  metamaterial: '메타격자 장갑',
  antimatter: '반물질',
  exoticParticles: '고에너지 특이입자',
  photonicCore: '광자 연산 소자',
  degenerateComposite: '축퇴 복합재',
  phaseCrystal: '위상 상수 결정',
  darin: '다린',
};

/** Precision inline geometric astrolabe line-art brass SVG inner geometry (24x24 viewBox) */
export const RESOURCE_ICONS: Record<ResourceId, string> = {
  'interstellar-hydrogen':
    '<circle cx="12" cy="12" r="2.2" fill="currentColor"/><ellipse cx="12" cy="12" rx="8.6" ry="3.8" transform="rotate(-35 12 12)"/><ellipse cx="12" cy="12" rx="8.6" ry="3.8" transform="rotate(35 12 12)"/>',
  'structural-ore':
    '<polygon points="4,9 12,3.5 20,9 17,19 7,19"/><polyline points="4,9 12,12.5 20,9"/><line x1="12" y1="3.5" x2="12" y2="19"/>',
  'silicate-rare-earth':
    '<polygon points="12,2.5 19,8.5 16.5,20.5 7.5,20.5 5,8.5"/><polygon points="12,6.5 15.5,10 14,17 10,17 8.5,10"/><line x1="12" y1="2.5" x2="12" y2="6.5"/>',
  'nebula-plasma':
    '<circle cx="12" cy="12" r="3.2"/><path d="M4.5 12 C4.5 5.8, 19.5 5.8, 19.5 12 C19.5 18.2, 4.5 18.2, 4.5 12 Z"/><ellipse cx="12" cy="12" rx="3.8" ry="8.8" stroke-dasharray="2.2 1.8"/>',
  'degenerate-nuclei':
    '<circle cx="12" cy="12" r="4.2"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><ellipse cx="12" cy="12" rx="9" ry="3.2"/><line x1="12" y1="2" x2="12" y2="22"/>',
  'metric-residue':
    '<polygon points="12,2.5 21.5,12 12,21.5 2.5,12" stroke-dasharray="3 2"/><circle cx="12" cy="12" r="5.2"/><polygon points="12,8.5 15.5,12 12,15.5 8.5,12" fill="currentColor"/>',
  structuralAlloy:
    '<polygon points="12,3 20,7.5 20,16.5 12,21 4,16.5 4,7.5"/><polygon points="12,7 16,9.5 16,14.5 12,17 8,14.5 8,9.5"/>',
  enrichedFuel:
    '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/><line x1="12" y1="3.5" x2="12" y2="8.5"/><line x1="4.8" y1="16.2" x2="9.2" y2="13.6"/><line x1="19.2" y1="16.2" x2="14.8" y2="13.6"/>',
  superconductor:
    '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.2"/><line x1="12" y1="2" x2="12" y2="6"/><line x1="12" y1="18" x2="12" y2="22"/><line x1="2" y1="12" x2="6" y2="12"/><line x1="18" y1="12" x2="22" y2="12"/>',
  metamaterial:
    '<polygon points="12,2 22,12 12,22 2,12"/><polygon points="12,6.5 17.5,12 12,17.5 6.5,12"/><line x1="12" y1="2" x2="12" y2="22"/>',
  antimatter:
    '<polygon points="12,3 19.5,16 4.5,16"/><polygon points="12,21 19.5,8 4.5,8"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/>',
  exoticParticles:
    '<circle cx="12" cy="12" r="3" fill="currentColor"/><circle cx="12" cy="12" r="6.5" stroke-dasharray="3 2"/><ellipse cx="12" cy="12" rx="9.5" ry="3.6" transform="rotate(-24 12 12)"/>',
  photonicCore:
    '<polygon points="8,3 16,3 21,8 21,16 16,21 8,21 3,16 3,8"/><polygon points="12,6.5 17.5,12 12,17.5 6.5,12"/>',
  degenerateComposite:
    '<rect x="4" y="4" width="16" height="16"/><rect x="8" y="8" width="8" height="8"/><line x1="4" y1="4" x2="8" y2="8"/><line x1="20" y1="4" x2="16" y2="8"/><line x1="4" y1="20" x2="8" y2="16"/><line x1="20" y1="20" x2="16" y2="16"/>',
  phaseCrystal:
    '<polygon points="12,2 15,9 22,12 15,15 12,22 9,15 2,12 9,9"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>',
  darin:
    '<circle cx="12" cy="12" r="9" stroke-dasharray="2 2"/><circle cx="12" cy="12" r="5.5"/><polygon points="12,8 16,12 12,16 8,12" fill="currentColor"/>',
};

/** Render a precision inline geometric brass SVG icon for a resource */
export const renderResourceIconSvg = (
  resourceId: ResourceId,
  className = 'res-icon-svg',
): string =>
  `<svg class="${className}" viewBox="0 0 24 24" aria-hidden="true">${RESOURCE_ICONS[resourceId]}</svg>`;
