// 第 2 版口径不变量（006 编码计划 8.1、AF-1）：下列场景的出园日都在 2027-03-01～2027-08-31（按第 2 版结算）。
// settle-v2.json 是本次（006）改动前的代码对这些场景算出的结果；改动后应逐字段相同（AC-5 后半句、FR-013）。
const pots = (...list) => list.map(([diameterCm, dailyPrice], i) => ({ position: i + 1, diameterCm: String(diameterCm), dailyPrice: String(dailyPrice) }));
const order = (id, checkIn, pickupDate, potList, over = {}) => ({ id, checkIn, pickupDate, transferredOn: null, renewedOn: null, pots: potList, ...over });
const pz = (id, start, end, cancelled = null) => ({ id, start, end, cancelled });

export const SCENARIOS_V2 = [
  { name: '养护日', chain: [order('A', '2027-05-01', '2027-05-10', pots([30, '4.50']))], checkOut: '2027-05-04' },
  { name: '大盆 35/34.9', chain: [order('A', '2027-05-01', '2027-05-15', pots([35, 4.5], ['34.9', 4.5]))], checkOut: '2027-05-11' },
  { name: '保底', chain: [order('A', '2027-05-01', '2027-05-05', pots([30, 4.5], [40, 3]))], checkOut: '2027-05-02' },
  { name: '保底 0 天', chain: [order('A', '2027-05-01', '2027-05-05', pots([30, 4.5], [40, 3]))], checkOut: '2027-05-01' },
  { name: '取整', chain: [order('B', '2027-05-01', '2027-05-08', pots([30, '3.085']))], checkOut: '2027-05-05' },
  { name: '代管加价', chain: [order('A', '2027-08-01', '2027-08-10', pots([30, 4], [40, 4]))], checkOut: '2027-08-31' },
  { name: '待处置', chain: [order('A', '2027-06-01', '2027-06-10', pots([30, 4]), { transferredOn: '2027-07-16' })], checkOut: '2027-07-20' },
  {
    name: '续寄两段',
    chain: [order('JY1', '2027-06-01', '2027-06-10', pots([30, 4]), { renewedOn: '2027-06-20' }), order('JY2', '2027-06-20', '2027-07-10', pots([30, 4]))],
    checkOut: '2027-07-05',
  },
  {
    name: '续寄三段',
    chain: [
      order('JY1', '2027-06-01', '2027-06-10', pots([30, 4]), { renewedOn: '2027-06-20' }),
      order('JY2', '2027-06-20', '2027-06-25', pots([30, 4]), { renewedOn: '2027-06-27' }),
      order('JY3', '2027-06-27', '2027-07-10', pots([30, 4])),
    ],
    checkOut: '2027-07-05',
  },
  { name: '暂停行', chain: [order('A', '2027-07-01', '2027-07-30', pots([30, 4]), { pauses: [pz(1, '2027-07-10', '2027-07-13')] })], checkOut: '2027-07-20' },
  {
    name: '暂停与代管、待处置重叠',
    chain: [order('A', '2027-06-01', '2027-06-20', pots([30, 4], [38, 4]), {
      transferredOn: '2027-07-28', pauses: [pz(1, '2027-06-25', '2027-06-28'), pz(2, '2027-08-02', '2027-08-03', '2027-08-01'), pz(3, '2027-08-05', '2027-08-06')],
    })],
    checkOut: '2027-08-10',
  },
  {
    name: '续寄链两段各有暂停',
    chain: [
      order('A', '2027-07-01', '2027-07-10', pots([36, 4]), { renewedOn: '2027-07-25', pauses: [pz(1, '2027-07-05', '2027-07-07')] }),
      order('B', '2027-07-25', '2027-08-10', pots([36, 4]), { pauses: [pz(2, '2027-08-01', '2027-08-02')] }),
    ],
    checkOut: '2027-08-27',
  },
  { name: '约定取回日在 3 月 1 日以前、出园日在 3 月以后', chain: [order('A', '2027-02-10', '2027-02-20', pots([37, 4], [34, 4]))], checkOut: '2027-03-05' },
  { name: '代管跨 8 月 31 日出园', chain: [order('A', '2027-08-15', '2027-08-25', pots([35, '2.35']))], checkOut: '2027-08-31' },
];
