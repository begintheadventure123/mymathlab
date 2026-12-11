export const layers = [
  ['surface', '损失曲面', '#5179b8'],
  ['ground', '参数平面', '#8294ab'],
  ['parameter', '参数点 P', '#19243a'],
  ['lifted', '曲面点 P′', '#19243a'],
  ['lossHeight', '损失高度 J(P)', '#465e7d'],
  ['crossW', 'w 截面与切线', '#087f82'],
  ['crossB', 'b 截面与切线', '#7051bb'],
  ['partialRuns', '偏导数的单位位移', '#517a8f'],
  ['plane', '切平面', '#ac6c36'],
  ['parameterVector', '参数向量 OP', '#a25e14'],
  ['gradient', '梯度 ∇J', '#b52e59'],
  ['negative', '负梯度 −∇J', '#326fbb'],
  ['unit', '单位梯度 ĝ', '#06806c'],
  ['steepest', '最陡上升线', '#642dc7'],
  ['direction', '选定切线 P′S', '#a45b09'],
  ['projection', '水平投影与距离', '#057b83'],
  ['rise', '垂直高度变化', '#8840a7'],
  ['descent', '下降位移与损失对照', '#2767a6'],
]

export const colors = Object.fromEntries(layers.map(([id, , color]) => [id, color]))

const base = ['ground', 'parameter', 'lifted']
const sections = ['crossW', 'crossB']
const slope = [...base, 'plane', 'gradient', 'unit', 'direction', 'projection', 'rise']

export const lessons = [
  {
    name: '参数与损失', title: '参数点怎样对应到损失曲面？', term: 'Parameter Space & Loss Surface',
    hint: '改变 w 或 b，沿竖线从地面上的 P 找到曲面上的 P′。这段竖直距离就是损失 J(P)。',
    layers: [...base, 'surface', 'lossHeight'], view: 'perspective',
  },
  {
    name: '偏导数', title: '梯度的两个分量从哪里来？', term: 'Partial Derivatives',
    hint: '沿 w 移动时固定 b，沿 b 移动时固定 w。虚线是曲面截线，实线是它在 P′ 处的切线。两条切线各自每走一个水平单位的高度变化，就是梯度的两个分量。',
    layers: [...base, 'surface', ...sections, 'partialRuns'], view: 'perspective',
  },
  {
    name: '切平面', title: '两条切线怎样决定一个平面？', term: 'Tangent Plane',
    hint: 'w 与 b 的切线交于 P′，并同在琥珀色切平面内。切平面保留 P′ 的高度和两个方向的坡度，因此给出曲面在 P 附近的一阶近似。',
    layers: [...base, 'surface', ...sections, 'plane'], view: 'perspective',
  },
  {
    name: '梯度向量', title: '这些地面箭头分别表示什么？', term: 'Gradient Vector',
    hint: '参数向量从原点 O 指向 P。梯度从 P 出发，指向损失上升最快的方向。负梯度朝反方向，单位梯度保留方向并把长度变为 1。',
    layers: ['ground', 'parameter', 'parameterVector', 'gradient', 'negative', 'unit'], view: 'top',
  },
  {
    name: '范数与坡度', title: '为什么地面箭头的长度等于最大坡度？', term: 'Gradient Norm',
    hint: '沿单位梯度方向走 1 个水平单位。对照俯视图的梯度箭头和坡度截面的竖边。坡度用竖边除以水平边，斜边长度由这两条边共同决定。',
    layers: slope, view: 'perspective', compare: true,
  },
  {
    name: '方向导数', title: '转动探测方向时，坡度怎样变化？', term: 'Directional Derivative',
    hint: '试试 0°、90°、180°。俯视图中梯度固定，探测方向转动。两者的夹角决定点积的正负和大小，走得越远，切平面上的高度变化越大。',
    layers: [...slope, 'steepest'], view: 'perspective', compare: true,
  },
  {
    name: '梯度下降', title: '沿负梯度走一步，损失会怎样变？', term: 'Gradient Descent',
    hint: '学习率 η 把负梯度缩放为实际更新向量。切平面给出新位置的预测高度 T，损失曲面给出实际高度。',
    layers: ['ground', 'surface', 'descent'], view: 'perspective',
  },
]

export const explorationLayers = [
  ...base, 'surface', 'lossHeight', 'plane', 'gradient', 'negative', 'unit',
  'steepest', 'direction', 'projection', 'rise',
]

export const format = (value, digits = 3) => {
  if (value === 0) return '0'
  if (Math.abs(value) < 10 ** -digits) return value.toExponential(1)
  return Number(value.toFixed(digits)).toString()
}

export const tuple = values => `(${values.map(value => format(value)).join(', ')})`

export function renderRows(entries) {
  return `<dl>${entries.map(([label, value, className = '']) =>
    `<div class="${className}"><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`
}
