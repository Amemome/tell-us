type PanelScaffoldDefinition = {
  id: string;
  title: string;
  todo: string;
};

const PANELS: readonly PanelScaffoldDefinition[] = [
  { id: 'opening', title: '오프닝 · 출항', todo: '5개 씬과 출항 트리거 연결' },
  { id: 'experts', title: '전문가 해제', todo: '분야별 동면 전문가와 기능 해금 연결' },
  { id: 'exploration', title: '심우주 탐사', todo: '구역, 비콘 좌표, 탐사 결과 연결' },
  { id: 'technology', title: '테크트리', todo: '11개 계통, 교차 선행 조건, 레벨업 연결' },
  { id: 'archive', title: '선대 문명 아카이브', todo: '탐사 기록과 해독 진행 연결' },
  { id: 'starn', title: '스타른 · 다린', todo: '껍질 돌파와 국소 상수 조율 연결' },
  { id: 'evolution', title: '문명 진화', todo: '개척선부터 행성계까지 단계 전환 연결' },
];

export const createPanelScaffold = (): HTMLElement => {
  const root = document.createElement('section');
  root.className = 'feature-panel-scaffold';
  root.setAttribute('aria-label', '추가 게임 기능');

  for (const panel of PANELS) {
    const section = document.createElement('section');
    section.id = `panel-${panel.id}`;
    section.dataset.implementationStatus = 'todo';

    const heading = document.createElement('h2');
    heading.textContent = panel.title;
    const note = document.createElement('p');
    note.textContent = `TODO: ${panel.todo}`;

    section.append(heading, note);
    root.append(section);
  }

  return root;
};

// TODO: Mount this scaffold when the feature-panel navigation is added.
