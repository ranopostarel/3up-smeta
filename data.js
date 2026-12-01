/* 3UP Сметы — справочники, шаблоны СУП (A–K), рейт-карта и демо-проекты */

export const UNITS = ['проект', 'смена', 'день', 'час', 'ролик', 'кадр', 'шт', 'чел'];

export const PROJECT_TYPES = [
  'Full AI',
  'Гибрид AI + CG',
  'Съёмка',
  'Адаптация / ТТ',
  'Фотопродакшн',
];

export const PROJECT_STATUSES = [
  { id: 'tender', label: 'Тендер' },
  { id: 'production', label: 'Продакшн' },
  { id: 'done', label: 'Завершён' },
  { id: 'archive', label: 'Архив' },
];

export const PAYMENT_STATUSES = [
  { id: 'planned', label: 'План' },
  { id: 'partial', label: 'Частично' },
  { id: 'paid', label: 'Оплачено' },
];

export const DEFAULT_SECTIONS = [
  { code: 'A', title: 'Разработка' },
  { code: 'B', title: 'Предпроизводственная подготовка' },
  { code: 'C', title: 'Актёры и права' },
  { code: 'D', title: 'Гонорары и команда' },
  { code: 'E', title: 'Съёмочное оборудование' },
  { code: 'F', title: 'Художественный департамент' },
  { code: 'G', title: 'Павильон и локации' },
  { code: 'H', title: 'Буфет и обеды' },
  { code: 'I', title: 'Транспорт' },
  { code: 'J', title: 'Экспедиционные расходы' },
  { code: 'K', title: 'Постпроизводство и AI' },
];

export const SECTION_COLORS = {
  A: '#0050ff',
  B: '#3b82f6',
  C: '#0f766e',
  D: '#1d4ed8',
  E: '#475569',
  F: '#b45309',
  G: '#64748b',
  H: '#94a3b8',
  I: '#52525b',
  J: '#71717a',
  K: '#525866',
};

export function uid(prefix = 'id') {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;
}

export function makeLayer(overrides = {}) {
  return {
    qty: 0,
    unit: 'проект',
    mult: 1,
    rate: 0,
    otHours: 0,
    otRate: 0,
    tax: 9,
    ...overrides,
  };
}

export function makeRow(name, out = {}, inPlan = {}, extra = {}) {
  return {
    id: uid('row'),
    name,
    note: extra.note || '',
    out: makeLayer(out),
    inPlan: makeLayer(inPlan),
    inFact: makeLayer({ qty: 0, unit: inPlan.unit || out.unit || 'проект', mult: 1, rate: 0, otHours: 0, otRate: 0, tax: inPlan.tax ?? 9, ...(extra.inFact || {}) }),
    payment: {
      status: extra.payment?.status || 'planned',
      paidAmount: extra.payment?.paidAmount || 0,
      contractor: extra.payment?.contractor || '',
    },
  };
}

export function makeEstimateSettings(overrides = {}) {
  return {
    taxMode: 'grossup', // 'grossup' = ceil(sub / (1 - t/100)) как в СУП; 'simple' = ceil(sub * (1 + t/100))
    outContingencyPct: 0,
    outMarkupPct: 10,
    outCreditMonths: 0,
    outCreditRatePct: 2,
    vatPct: 22,
    inReservePct: 0,
    inAgencyFeePct: 0, // АК от себестоимости IN (напр. 10% для Avito)
    inCreditMonths: 0,
    inCreditRatePct: 2,
    targetMarginPct: 20,
    ...overrides,
  };
}

export const INITIAL_RATE_CARD = [
  // A. Разработка
  { id: 'rc_1', section: 'A', name: 'Креатив / Режиссёрский тритмент и борды', unit: 'проект', inRate: 120000, outRate: 160000, tax: 9 },
  { id: 'rc_2', section: 'A', name: 'Арт-дирекшн и визуальная концепция', unit: 'проект', inRate: 100000, outRate: 140000, tax: 9 },
  { id: 'rc_3', section: 'A', name: 'Дирсёрч и подбор команды', unit: 'проект', inRate: 30000, outRate: 0, tax: 9 },
  // C. Актёры и права
  { id: 'rc_4', section: 'C', name: 'Кастинг-директор', unit: 'проект', inRate: 60000, outRate: 80000, tax: 9 },
  { id: 'rc_5', section: 'C', name: 'Актёр главной роли (смена + права 1 год)', unit: 'чел', inRate: 120000, outRate: 160000, tax: 9 },
  { id: 'rc_6', section: 'C', name: 'Диктор / озвучка + студия + права OLV 1 год', unit: 'проект', inRate: 25000, outRate: 45000, tax: 7 },
  { id: 'rc_7', section: 'C', name: 'Права на музыку (оригинальный трек, 1 год РФ)', unit: 'проект', inRate: 120000, outRate: 160000, tax: 9 },
  // D. Гонорары и команда
  { id: 'rc_8', section: 'D', name: 'Режиссёр', unit: 'проект', inRate: 300000, outRate: 400000, tax: 9 },
  { id: 'rc_9', section: 'D', name: 'Исполнительный продюсер', unit: 'проект', inRate: 150000, outRate: 200000, tax: 9 },
  { id: 'rc_10', section: 'D', name: 'Линейный / AI-продюсер', unit: 'проект', inRate: 100000, outRate: 140000, tax: 9 },
  { id: 'rc_11', section: 'D', name: 'Оператор-постановщик (DOP)', unit: 'смена', inRate: 150000, outRate: 180000, tax: 9 },
  { id: 'rc_12', section: 'D', name: 'Фокус-пуллер (профсоюз)', unit: 'смена', inRate: 34000, outRate: 34000, tax: 9 },
  { id: 'rc_13', section: 'D', name: 'Механик камеры (профсоюз)', unit: 'смена', inRate: 18000, outRate: 18000, tax: 9 },
  { id: 'rc_14', section: 'D', name: 'Гафер', unit: 'смена', inRate: 25000, outRate: 30000, tax: 9 },
  { id: 'rc_15', section: 'D', name: 'Осветитель / Грип', unit: 'смена', inRate: 18000, outRate: 22000, tax: 9 },
  // E–I. Съёмка
  { id: 'rc_16', section: 'E', name: 'Камера + оптика (комплект)', unit: 'смена', inRate: 90000, outRate: 115000, tax: 0 },
  { id: 'rc_17', section: 'E', name: 'Световое оборудование (комплект)', unit: 'смена', inRate: 60000, outRate: 80000, tax: 0 },
  { id: 'rc_18', section: 'F', name: 'Художник-постановщик', unit: 'проект', inRate: 80000, outRate: 100000, tax: 9 },
  { id: 'rc_19', section: 'F', name: 'Реквизит и декорирование', unit: 'проект', inRate: 80000, outRate: 100000, tax: 12 },
  { id: 'rc_20', section: 'G', name: 'Аренда павильона / локации', unit: 'смена', inRate: 120000, outRate: 150000, tax: 0 },
  { id: 'rc_21', section: 'H', name: 'Буфет и обеды на площадке', unit: 'чел', inRate: 1500, outRate: 2000, tax: 0 },
  { id: 'rc_22', section: 'I', name: 'Камерваген / Светобаза', unit: 'смена', inRate: 20000, outRate: 25000, tax: 0 },
  // K. Постпроизводство и AI
  { id: 'rc_23', section: 'K', name: 'AI-генерация статики и консистентных героев', unit: 'проект', inRate: 140000, outRate: 190000, tax: 6 },
  { id: 'rc_24', section: 'K', name: 'AI-генерация видео (I2V / шоты)', unit: 'проект', inRate: 220000, outRate: 300000, tax: 6 },
  { id: 'rc_25', section: 'K', name: 'Лицензии и токены AI-сервисов (Higgsfield, Seedance, Kling)', unit: 'проект', inRate: 80000, outRate: 110000, tax: 6 },
  { id: 'rc_26', section: 'K', name: '3D / CG-ассеты, симуляции и интеграция продукта', unit: 'проект', inRate: 180000, outRate: 240000, tax: 9 },
  { id: 'rc_27', section: 'K', name: 'Монтаж и сборка мастеров', unit: 'час', inRate: 4500, outRate: 6000, tax: 6 },
  { id: 'rc_28', section: 'K', name: 'Композитинг / Cleanup / Пэкшот', unit: 'проект', inRate: 120000, outRate: 160000, tax: 9 },
  { id: 'rc_29', section: 'K', name: 'Цветокоррекция (DaVinci Resolve)', unit: 'час', inRate: 14000, outRate: 18000, tax: 9 },
  { id: 'rc_30', section: 'K', name: 'Саунд-дизайн, музыка и сведение по ТТ', unit: 'проект', inRate: 90000, outRate: 130000, tax: 7 },
  { id: 'rc_31', section: 'K', name: 'Технический вывод и ресайзы по ТТ площадок (OLV / Smart TV / DOOH)', unit: 'проект', inRate: 40000, outRate: 65000, tax: 6 },
];

export function buildTemplateSections(templateId) {
  const byCode = Object.fromEntries(
    DEFAULT_SECTIONS.map((s) => [s.code, { id: uid('sec'), code: s.code, title: s.title, collapsed: false, rows: [] }])
  );

  if (templateId === 'full_ai') {
    byCode.A.rows = [
      makeRow('Креативный подход, сториборд и аниматик', { qty: 1, unit: 'проект', rate: 160000, tax: 9 }, { qty: 1, unit: 'проект', rate: 110000, tax: 9 }),
      makeRow('Арт-дирекшн и референс-пак', { qty: 1, unit: 'проект', rate: 140000, tax: 9 }, { qty: 1, unit: 'проект', rate: 95000, tax: 6 }),
    ];
    byCode.C.rows = [
      makeRow('Диктор (запись + студия + права OLV 1 год)', { qty: 1, unit: 'проект', rate: 55000, tax: 9 }, { qty: 1, unit: 'проект', rate: 30000, tax: 7 }),
    ];
    byCode.D.rows = [
      makeRow('Режиссёр', { qty: 1, unit: 'проект', rate: 360000, tax: 9 }, { qty: 1, unit: 'проект', rate: 260000, tax: 9 }),
      makeRow('Исполнительный продюсер', { qty: 1, unit: 'проект', rate: 180000, tax: 9 }, { qty: 1, unit: 'проект', rate: 140000, tax: 9 }),
      makeRow('AI-продюсер / координатор', { qty: 1, unit: 'проект', rate: 120000, tax: 9 }, { qty: 1, unit: 'проект', rate: 80000, tax: 6 }),
    ];
    byCode.K.rows = [
      makeRow('AI-генерация ключевых кадров и персонажей', { qty: 1, unit: 'проект', rate: 220000, tax: 9 }, { qty: 1, unit: 'проект', rate: 150000, tax: 6 }),
      makeRow('AI-генерация видео (шоты 1080p / апскейл)', { qty: 1, unit: 'проект', rate: 320000, tax: 9 }, { qty: 1, unit: 'проект', rate: 220000, tax: 6 }),
      makeRow('Лицензии и токены AI-сервисов', { qty: 1, unit: 'проект', rate: 140000, tax: 9 }, { qty: 1, unit: 'проект', rate: 100000, tax: 6 }),
      makeRow('Монтаж, композитинг и сборка пэкшотов', { qty: 20, unit: 'час', rate: 6000, tax: 9 }, { qty: 20, unit: 'час', rate: 4000, tax: 6 }),
      makeRow('Цветокоррекция', { qty: 4, unit: 'час', rate: 18000, tax: 9 }, { qty: 4, unit: 'час', rate: 14000, tax: 9 }),
      makeRow('Оригинальная музыка, саунд-дизайн и сведение', { qty: 1, unit: 'проект', rate: 180000, tax: 9 }, { qty: 1, unit: 'проект', rate: 120000, tax: 7 }),
      makeRow('Подготовка версий и ТТ площадок', { qty: 1, unit: 'проект', rate: 80000, tax: 9 }, { qty: 1, unit: 'проект', rate: 45000, tax: 6 }),
    ];
  } else if (templateId === 'hybrid') {
    byCode.A.rows = [
      makeRow('Режиссёрская разработка и превиз', { qty: 1, unit: 'проект', rate: 180000, tax: 9 }, { qty: 1, unit: 'проект', rate: 120000, tax: 9 }),
    ];
    byCode.D.rows = [
      makeRow('Режиссёр', { qty: 1, unit: 'проект', rate: 320000, tax: 9 }, { qty: 1, unit: 'проект', rate: 240000, tax: 9 }),
      makeRow('Исполнительный продюсер', { qty: 1, unit: 'проект', rate: 180000, tax: 9 }, { qty: 1, unit: 'проект', rate: 140000, tax: 9 }),
      makeRow('CG-супервайзер', { qty: 1, unit: 'проект', rate: 160000, tax: 9 }, { qty: 1, unit: 'проект', rate: 120000, tax: 9 }),
    ];
    byCode.K.rows = [
      makeRow('3D-моделирование, анимация и рендер продукта', { qty: 1, unit: 'проект', rate: 420000, tax: 9 }, { qty: 1, unit: 'проект', rate: 300000, tax: 9 }),
      makeRow('AI-генерация сред и персонажей', { qty: 1, unit: 'проект', rate: 260000, tax: 9 }, { qty: 1, unit: 'проект', rate: 180000, tax: 6 }),
      makeRow('Токены и рендер-ферма', { qty: 1, unit: 'проект', rate: 110000, tax: 9 }, { qty: 1, unit: 'проект', rate: 75000, tax: 6 }),
      makeRow('Композитинг, экраны UI и клинап', { qty: 1, unit: 'проект', rate: 200000, tax: 9 }, { qty: 1, unit: 'проект', rate: 140000, tax: 6 }),
      makeRow('Цветокоррекция и финализация', { qty: 5, unit: 'час', rate: 18000, tax: 9 }, { qty: 5, unit: 'час', rate: 14000, tax: 9 }),
      makeRow('Саунд-дизайн, вокал/диктор и сведение', { qty: 1, unit: 'проект', rate: 210000, tax: 9 }, { qty: 1, unit: 'проект', rate: 150000, tax: 7 }),
      makeRow('Вывод всех мастеров и ТТ (16:9, 1:1, 9:16)', { qty: 1, unit: 'проект', rate: 95000, tax: 9 }, { qty: 1, unit: 'проект', rate: 55000, tax: 6 }),
    ];
  } else if (templateId === 'shoot') {
    byCode.A.rows = [
      makeRow('Режиссёрский тритмент и раскадровка', { qty: 1, unit: 'проект', rate: 150000, tax: 9 }, { qty: 1, unit: 'проект', rate: 100000, tax: 9 }),
    ];
    byCode.B.rows = [
      makeRow('Скаут локаций и освоение', { qty: 1, unit: 'проект', rate: 80000, tax: 9 }, { qty: 1, unit: 'проект', rate: 60000, tax: 9 }),
    ];
    byCode.C.rows = [
      makeRow('Кастинг', { qty: 1, unit: 'проект', rate: 90000, tax: 9 }, { qty: 1, unit: 'проект', rate: 70000, tax: 9 }),
      makeRow('Актёры главной роли (смена + права 1 год)', { qty: 2, unit: 'чел', rate: 180000, tax: 9 }, { qty: 2, unit: 'чел', rate: 140000, tax: 9 }),
    ];
    byCode.D.rows = [
      makeRow('Режиссёр-постановщик', { qty: 1, unit: 'проект', rate: 450000, tax: 9 }, { qty: 1, unit: 'проект', rate: 350000, tax: 9 }),
      makeRow('Оператор-постановщик (DOP)', { qty: 1, unit: 'смена', rate: 180000, tax: 9 }, { qty: 1, unit: 'смена', rate: 150000, tax: 9 }),
      makeRow('Исполнительный продюсер', { qty: 1, unit: 'проект', rate: 200000, tax: 9 }, { qty: 1, unit: 'проект', rate: 160000, tax: 9 }),
      makeRow('Фокус-пуллер', { qty: 1, unit: 'смена', rate: 34000, otHours: 2, otRate: 5000, tax: 9 }, { qty: 1, unit: 'смена', rate: 34000, otHours: 2, otRate: 5000, tax: 9 }),
      makeRow('Механик камеры', { qty: 1, unit: 'смена', rate: 18000, otHours: 2, otRate: 3500, tax: 9 }, { qty: 1, unit: 'смена', rate: 18000, otHours: 2, otRate: 3500, tax: 9 }),
      makeRow('Гафер', { qty: 1, unit: 'смена', rate: 30000, tax: 9 }, { qty: 1, unit: 'смена', rate: 25000, tax: 9 }),
      makeRow('Осветители', { qty: 1, unit: 'смена', mult: 3, rate: 22000, tax: 9 }, { qty: 1, unit: 'смена', mult: 3, rate: 18000, tax: 9 }),
    ];
    byCode.E.rows = [
      makeRow('Камера, оптика, плейбек', { qty: 1, unit: 'смена', rate: 140000, tax: 0 }, { qty: 1, unit: 'смена', rate: 110000, tax: 0 }),
      makeRow('Световое оборудование', { qty: 1, unit: 'смена', rate: 95000, tax: 0 }, { qty: 1, unit: 'смена', rate: 75000, tax: 0 }),
    ];
    byCode.F.rows = [
      makeRow('Художник-постановщик + команда', { qty: 1, unit: 'проект', rate: 160000, tax: 9 }, { qty: 1, unit: 'проект', rate: 120000, tax: 9 }),
      makeRow('Реквизит, декор и костюмы', { qty: 1, unit: 'проект', rate: 150000, tax: 12 }, { qty: 1, unit: 'проект', rate: 110000, tax: 12 }),
    ];
    byCode.G.rows = [
      makeRow('Аренда павильона / локации', { qty: 1, unit: 'смена', rate: 160000, tax: 0 }, { qty: 1, unit: 'смена', rate: 130000, tax: 0 }),
    ];
    byCode.H.rows = [
      makeRow('Кейтеринг и обеды (группа 25 чел.)', { qty: 25, unit: 'чел', rate: 1800, tax: 0 }, { qty: 25, unit: 'чел', rate: 1400, tax: 0 }),
    ];
    byCode.I.rows = [
      makeRow('Камерваген, светобаза и транспорт цехов', { qty: 1, unit: 'смена', rate: 75000, tax: 0 }, { qty: 1, unit: 'смена', rate: 60000, tax: 0 }),
    ];
    byCode.K.rows = [
      makeRow('Монтаж и сборка', { qty: 1, unit: 'проект', rate: 110000, tax: 9 }, { qty: 1, unit: 'проект', rate: 80000, tax: 6 }),
      makeRow('Цветокоррекция и клинап', { qty: 1, unit: 'проект', rate: 140000, tax: 9 }, { qty: 1, unit: 'проект', rate: 100000, tax: 9 }),
      makeRow('Музыка, звук и озвучка', { qty: 1, unit: 'проект', rate: 160000, tax: 9 }, { qty: 1, unit: 'проект', rate: 110000, tax: 7 }),
    ];
  } else if (templateId === 'addcost') {
    byCode.K.rows = [
      makeRow('Техсборка монтажа / адаптация', { qty: 5, unit: 'час', rate: 5000, tax: 0 }, { qty: 5, unit: 'час', rate: 3500, tax: 6 }),
      makeRow('Арт-директор / контроль качества', { qty: 1, unit: 'проект', rate: 25000, tax: 0 }, { qty: 1, unit: 'проект', rate: 15000, tax: 6 }),
      makeRow('Подготовка и проверка ПТТ', { qty: 1, unit: 'проект', rate: 20000, tax: 0 }, { qty: 1, unit: 'проект', rate: 10000, tax: 6 }),
    ];
  }

  return Object.values(byCode);
}

export function createDemoProjects() {
  const now = new Date().toISOString();

  // Project 1: Avito Full AI
  const p1MainSections = buildTemplateSections('full_ai');
  const p1OptionSections = buildTemplateSections('addcost');
  p1OptionSections.find((s) => s.code === 'K').rows = [
    makeRow('Радиоролики 20 с (3 версии, адаптация текста и сведение)', { qty: 3, unit: 'ролик', rate: 35000, tax: 9 }, { qty: 3, unit: 'ролик', rate: 22000, tax: 7 }),
    makeRow('Дикторы для радио (3 голоса + права РФ 1 год)', { qty: 3, unit: 'чел', rate: 30000, tax: 9 }, { qty: 3, unit: 'чел', rate: 18000, tax: 7 }),
  ];

  const p1 = {
    id: uid('proj'),
    name: 'Авито · Гендерные праздники',
    client: 'Авито Товары',
    type: 'Full AI',
    status: 'production',
    producer: 'Роман Машарин',
    deadline: '2026-12-18',
    clientCap: 2900000,
    notes: 'Два ролика Full AI + адаптации под Smart TV и OLV. АК 10% считается от себестоимости IN.',
    createdAt: now,
    estimates: [
      {
        id: uid('est'),
        name: 'Основная смета · Full AI',
        kind: 'main', // 'main' | 'addcost' | 'option'
        isPrimary: true,
        updatedAt: now,
        settings: makeEstimateSettings({ outMarkupPct: 10, vatPct: 22, inAgencyFeePct: 10, targetMarginPct: 20 }),
        sections: p1MainSections,
        snapshots: [
          {
            id: uid('snap'),
            label: 'Тендерная версия v1',
            createdAt: '2026-11-28T11:30:00.000Z',
            outBeforeVat: 2580000,
            outWithVat: 3147600,
            inTotal: 1945000,
            marginPct: 24.6,
          },
        ],
      },
      {
        id: uid('est'),
        name: 'Опция · 3 радиоролика',
        kind: 'option',
        isPrimary: false,
        updatedAt: now,
        settings: makeEstimateSettings({ outMarkupPct: 10, vatPct: 22, inAgencyFeePct: 0, targetMarginPct: 25 }),
        sections: p1OptionSections,
        snapshots: [],
      },
    ],
  };

  // Project 2: Yandex Hybrid + Addcost
  const p2MainSections = buildTemplateSections('hybrid');
  const p2AddcostSections = buildTemplateSections('addcost');
  const p2 = {
    id: uid('proj'),
    name: 'Яндекс Плюс · Баллдёжная кампания',
    client: 'ООО «Яндекс Плюс»',
    type: 'Гибрид AI + CG',
    status: 'production',
    producer: 'Роман Машарин',
    deadline: '2026-12-05',
    clientCap: 3500000,
    notes: 'Мастер 15 с (16:9, 1:1, 9:16) + 7 площадок OLV. Пэкшоты с 3D-монетками и экранами приложения.',
    createdAt: now,
    estimates: [
      {
        id: uid('est'),
        name: 'Основная смета · Гибрид 15 с',
        kind: 'main',
        isPrimary: true,
        updatedAt: now,
        settings: makeEstimateSettings({ outMarkupPct: 10, vatPct: 22, targetMarginPct: 20 }),
        sections: p2MainSections,
        snapshots: [],
      },
      {
        id: uid('est'),
        name: 'Допкост · Медиафасады декабрь',
        kind: 'addcost',
        isPrimary: false,
        updatedAt: now,
        settings: makeEstimateSettings({ outMarkupPct: 10, vatPct: 22, targetMarginPct: 25 }),
        sections: p2AddcostSections,
        snapshots: [],
      },
    ],
  };

  // Project 3: Shoot 1 day template
  const p3 = {
    id: uid('proj'),
    name: '3UP · Шаблон съёмочного ролика (1 смена)',
    client: 'Новый клиент',
    type: 'Съёмка',
    status: 'tender',
    producer: 'Роман Машарин',
    deadline: '2026-12-25',
    clientCap: 4500000,
    notes: 'Базовая структура разделов A–K со ставками техцехов и расчётом переработок.',
    createdAt: now,
    estimates: [
      {
        id: uid('est'),
        name: 'Основная смета · 1 смена',
        kind: 'main',
        isPrimary: true,
        updatedAt: now,
        settings: makeEstimateSettings({ outMarkupPct: 10, vatPct: 22, targetMarginPct: 20 }),
        sections: buildTemplateSections('shoot'),
        snapshots: [],
      },
    ],
  };

  return [p1, p2, p3];
}
