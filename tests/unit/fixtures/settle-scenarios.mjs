// 原口径不变量（003 编码计划 8.1）：下列场景的出园日都早于 2027-03-01（按原口径结算）。
// settle-original.json 是本次改动前的代码对这些场景算出的结果；改动后除新增的 rules 字段外应逐字段相同（IM-1、IM-2）。
const pots = (...list) => list.map(([diameterCm, dailyPrice], i) => ({ position: i + 1, diameterCm: String(diameterCm), dailyPrice: String(dailyPrice) }));
const order = (id, checkIn, pickupDate, potList, over = {}) => ({ id, checkIn, pickupDate, transferredOn: null, renewedOn: null, pots: potList, ...over });
const pz = (id, start, end, cancelled = null) => ({ id, start, end, cancelled });

export const SCENARIOS = [
  { name: '养护日', chain: [order('A', '2026-12-01', '2026-12-10', pots([30, '4.50']))], checkOut: '2026-12-04' },
  { name: '大盆倍率 40/39', chain: [order('A', '2026-12-01', '2026-12-15', pots([40, 4.5], [39, 4.5]))], checkOut: '2026-12-11' },
  { name: '35～39.9 厘米原口径按原价', chain: [order('A', '2027-02-01', '2027-02-10', pots([35, 4], [37.5, 4], [39.9, 4], [40, 4]))], checkOut: '2027-02-28' },
  { name: '保底', chain: [order('A', '2026-12-01', '2026-12-05', pots([30, 4.5], [40, 3]))], checkOut: '2026-12-02' },
  { name: '保底 0 天', chain: [order('A', '2026-12-01', '2026-12-05', pots([30, 4.5], [40, 3]))], checkOut: '2026-12-01' },
  { name: '取整', chain: [order('B', '2026-12-01', '2026-12-08', pots([30, '3.085']))], checkOut: '2026-12-05' },
  { name: '代管加价', chain: [order('A', '2026-12-01', '2026-12-10', pots([30, 4], [40, 4]))], checkOut: '2026-12-20' },
  { name: '待处置', chain: [order('A', '2026-12-01', '2026-12-10', pots([30, 4]), { transferredOn: '2027-01-17' })], checkOut: '2027-01-20' },
  {
    name: '续寄两段',
    chain: [order('JY1', '2026-12-01', '2026-12-10', pots([30, 4]), { renewedOn: '2026-12-20' }), order('JY2', '2026-12-20', '2027-01-10', pots([30, 4]))],
    checkOut: '2027-01-05',
  },
  {
    name: '续寄三段',
    chain: [
      order('JY1', '2026-12-01', '2026-12-10', pots([30, 4]), { renewedOn: '2026-12-20' }),
      order('JY2', '2026-12-20', '2026-12-25', pots([30, 4]), { renewedOn: '2026-12-27' }),
      order('JY3', '2026-12-27', '2027-01-10', pots([30, 4])),
    ],
    checkOut: '2027-01-05',
  },
  { name: '暂停行', chain: [order('A', '2027-02-01', '2027-03-01', pots([30, 4]), { pauses: [pz(1, '2027-02-10', '2027-02-13')] })], checkOut: '2027-02-20' },
  {
    name: '暂停与代管、待处置重叠',
    chain: [order('A', '2026-12-01', '2026-12-20', pots([30, 4], [38, 4]), {
      transferredOn: '2027-01-30', pauses: [pz(1, '2026-12-25', '2026-12-28'), pz(2, '2027-02-02', '2027-02-03')],
    })],
    checkOut: '2027-02-10',
  },
  {
    name: '续寄链两段各有暂停',
    chain: [
      order('A', '2027-01-01', '2027-01-10', pots([36, 4]), { renewedOn: '2027-01-25', pauses: [pz(1, '2027-01-05', '2027-01-07')] }),
      order('B', '2027-01-25', '2027-02-10', pots([36, 4]), { pauses: [pz(2, '2027-02-01', '2027-02-02')] }),
    ],
    checkOut: '2027-02-27',
  },
];
