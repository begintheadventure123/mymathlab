import { DEFAULTS, POINT_LIMIT, evaluate, lossAt, tangentHeight } from './math.js'
import { createScene } from './scene.js'
import { createComparison } from './comparison.js'
import { colors as layerColors, explorationLayers, format, layers, lessons, renderRows, tuple } from './lessons.js'
const points = [
  ['p', 'P', 'parameter', '参数起点', '当前的参数 (w, b)。'],
  ['q', 'Q', 'projection', '参数终点', '从 P 沿选定方向走 d 后到达的点。'],
  ['p-lifted', 'P′', 'lifted', '曲面起点', 'P 对应的损失曲面点，高度是 J(P)。'],
  ['h', 'H', 'projection', '等高投影', '与 Q 共用参数坐标，与 P′ 等高。'],
  ['s', 'S', 'direction', '切平面终点', '与 Q 共用参数坐标，高度由切平面给出。'],
]

const controls = {
  w: ['权重 w', -POINT_LIMIT, POINT_LIMIT, 0.01],
  b: ['偏置 b', -POINT_LIMIT, POINT_LIMIT, 0.01],
  angle: ['相对梯度的转角 θ', -180, 180, 1],
  distance: ['水平移动距离 d', 0, 1.5, 0.01],
  rate: ['学习率 η', 0, 1, 0.01],
}

function field(key) {
  const [label, min, max, step] = controls[key]
  return `<div class="field">
    <label for="${key}">${label}</label>
    <input id="${key}-number" aria-label="${label}（数值）" type="number" min="${min}" max="${max}" step="any" value="${DEFAULTS[key]}">
    <input id="${key}" aria-label="${label}（滑杆）" type="range" min="${min}" max="${max}" step="${step}" value="${DEFAULTS[key]}">
  </div>`
}

export function mountGradient(root) {
  const state = { ...DEFAULTS }
  let stepCount = 0
  let lastStep = null
  let view = 'perspective'
  let activeLesson = 0
  let guided = true
  let highlight = false
  const lessonLayers = lessons.map(lesson => new Set(lesson.layers))
  const freeLayers = new Set(explorationLayers)
  const selectedLayers = () => guided ? lessonLayers[activeLesson] : freeLayers
  const values = () => evaluate(guided && activeLesson === 4 ? { ...state, angle: 0, distance: 1 } : state)
  let scene
  root.innerHTML = `
    <header class="site-header">
      <div class="header-inner">
        <div class="brand"><span class="brand-mark" aria-hidden="true">∇</span> ML Math Lab</div>
        <div class="mode-controls" role="group" aria-label="学习模式">
          <button id="guided-mode" type="button" aria-pressed="true">引导学习</button>
          <button id="free-mode" type="button" aria-pressed="false">自由探索</button>
        </div>
      </div>
    </header>
    <main class="page">
      <section class="intro">
        <div><h1>梯度与切平面</h1><p>转动曲面，观察梯度如何决定切平面上升的方向和速度。</p></div>
        <div class="formula-badge" aria-label="损失函数">J(w, b) = w² + b²</div>
      </section>
      <section id="lesson" class="card lesson" aria-labelledby="lesson-title">
        <nav aria-label="学习步骤">
          ${lessons.map(({ name }, index) => `<button data-lesson="${index}" type="button">${index + 1}. ${name}</button>`).join('')}
        </nav>
        <div class="lesson-summary">
          <div>
            <div id="lesson-term" class="lesson-term"></div>
            <h2 id="lesson-title" tabindex="-1"></h2>
            <p id="lesson-hint"></p>
          </div>
          <div class="lesson-navigation">
            <button id="previous-lesson" type="button">上一步</button>
            <button id="next-lesson" type="button">下一步</button>
          </div>
        </div>
      </section>
      <div class="workbench">
        <section class="card scene-card" aria-labelledby="scene-title">
          <div class="card-bar">
            <h2 id="scene-title">三维场景 <span>3D Scene</span></h2>
            <div class="view-controls" role="group" aria-label="场景工具">
              <button data-view="perspective" type="button" aria-pressed="true">透视</button>
              <button data-view="top" type="button" aria-pressed="false">俯视</button>
              <button data-view="front" type="button" aria-pressed="false" title="沿 b 轴观察 w–J 截面">正视</button>
              <button data-view="side" type="button" aria-pressed="false" title="沿 w 轴观察 b–J 截面">侧视</button>
              <button data-view="triangle" type="button" aria-pressed="false">坡度侧视</button>
              <button id="fit-view" type="button">适配画面</button>
              <span id="norm-tool" hidden>
                <button id="highlight-norm" type="button" aria-pressed="false">突出显示梯度范数</button>
              </span>
              <a class="controls-link" href="#controls-title">实验控制</a>
            </div>
          </div>
          <div class="scene-views">
            <div id="stage" aria-label="损失曲面、切平面与梯度的交互式三维示意图"></div>
            <div id="comparison" class="comparison" hidden>
              <figure>
                <figcaption>参数平面俯视 <span>Top View</span></figcaption>
                <canvas id="top-plot" aria-label="从 P 出发的梯度与水平探测位移" aria-describedby="top-description"></canvas>
                <p id="top-description"></p>
              </figure>
              <figure>
                <figcaption>坡度截面 <span>Slope Cross-Section</span></figcaption>
                <canvas id="section-plot" aria-label="由水平距离、竖直高度变化和斜边组成的坡度三角形" aria-describedby="section-description"></canvas>
                <p id="section-description">横轴沿探测方向，竖轴为损失高度。俯视图与截面共用单位比例。</p>
              </figure>
            </div>
          </div>
          <div class="scene-footer">
            <span class="mouse-help">左键拖动旋转 · 滚轮缩放 · 右键拖动平移</span>
            <span class="touch-help">单指旋转 · 双指缩放或平移</span>
            <span>网格每格 1 单位 · 三轴等比例 · 曲面和切平面显示局部范围</span>
          </div>
        </section>
        <div class="experiment-panel">
          <section class="card settings" aria-labelledby="controls-title">
            <div class="card-bar"><h2 id="controls-title">实验控制 <span>Controls</span></h2><button id="reset" type="button">重置</button></div>
            <div class="settings-content">
              <fieldset>
                <legend>参数点 <span>Parameter Point</span></legend>
                ${field('w')}${field('b')}
              </fieldset>
              <fieldset id="probe-controls">
                <legend>探测方向 <span>Direction</span></legend>
                ${field('angle')}
                <div class="quick-directions" role="group" aria-label="预设方向">
                  <button type="button" data-angle="0" aria-pressed="true">顺梯度 0°</button>
                  <button type="button" data-angle="90" aria-pressed="false">垂直 90°</button>
                  <button type="button" data-angle="180" aria-pressed="false">逆梯度 180°</button>
                </div>
                ${field('distance')}
              </fieldset>
              <fieldset id="descent-controls">
                <legend>梯度下降 <span>Gradient Descent</span></legend>
                ${field('rate')}
                <button class="primary" id="step" type="button">执行一步梯度下降</button>
                <p class="step-status" id="step-status" role="status"></p>
              </fieldset>
            </div>
          </section>
          <section class="card readings" id="lesson-readings" aria-labelledby="lesson-readings-title">
            <div class="card-bar"><h2 id="lesson-readings-title">观察与读数</h2></div>
            <div class="lesson-tools" id="surface-tool" hidden>
              <label><input type="checkbox" id="surface-toggle" checked> 显示蓝色损失曲面</label>
            </div>
            <div id="lesson-values"></div>
            <p id="lesson-note" class="lesson-note"></p>
          </section>
          <section class="card readings" id="free-readings" aria-labelledby="readings-title">
            <div class="card-bar"><h2 id="readings-title">实时计算 <span>Live Values</span></h2></div>
            <div id="readings"></div>
            <details class="reading-details">
              <summary>更多计算值</summary>
              <div id="extra-readings"></div>
            </details>
          </section>
        </div>
        <div class="card geometry-guide">
          <section class="point-guide" id="point-guide" aria-labelledby="point-guide-title">
            <h3 id="point-guide-title">图中的点</h3>
            <dl class="point-grid">
              ${points.map(([key, symbol, layer, title, description]) => `<div data-point="${key}" style="--point-color:${layerColors[layer]}">
                <dt><span class="point-symbol">${symbol}</span> ${title}</dt>
                <dd>${description}</dd>
                <dd class="point-coordinate" id="point-${key}"></dd>
              </div>`).join('')}
            </dl>
          </section>
          <section class="triangle-panel" id="triangle-panel" aria-labelledby="triangle-title">
            <h3 id="triangle-title">坡度三角形</h3>
            <dl class="triangle-grid">
              <div style="--segment-color:${layerColors.projection}">
                <dt>水平距离 <span>P′ → H</span></dt><dd id="triangle-run"></dd>
              </div>
              <div style="--segment-color:${layerColors.rise}">
                <dt>垂直变化 <span>H → S</span></dt><dd id="triangle-rise"></dd>
              </div>
              <div style="--segment-color:${layerColors.direction}">
                <dt>3D 线长 <span>P′ → S</span></dt><dd id="triangle-length"></dd>
              </div>
            </dl>
            <p id="triangle-slope"></p>
          </section>
        </div>
        <details class="card layers-card" id="layers-card">
          <summary>显示图层 <span>Layers</span></summary>
          <div class="layers">
            ${layers.map(([id, label, color]) => `<label class="layer" style="--layer-color:${color}">
              <input type="checkbox" data-layer="${id}" checked><span>${label}</span>
            </label>`).join('')}
          </div>
        </details>
        <section class="card explanation" id="full-explanation" aria-labelledby="why-title">
          <h2 id="why-title">为什么梯度范数等于最大坡度？</h2>
          <p>在参数平面取单位方向 <strong>u</strong>，从 P 出发走水平距离 <strong>d</strong>。切平面上的高度变化是
            <span class="math">ΔJ<sub>tan</sub> = d(∇J · u)</span>，所以方向导数（Directional Derivative），也就是坡度，
            等于 <span class="math">ΔJ<sub>tan</sub>/d = ‖∇J‖ cos θ</span>（当 <span class="math">d &gt; 0</span>）。
            坡度衡量每走一个水平单位时的高度变化。</p>
          <div class="proof-grid">
            <div class="proof-slope"><span>最大坡度 · Maximum slope</span><strong id="max-slope"></strong><small>沿梯度方向时 cos θ = 1</small></div>
            <div class="proof-length"><span>单位水平位移对应的 3D 线长</span><strong id="unit-length"></strong><small>水平边与垂直边用勾股定理合成</small></div>
          </div>
          <p id="origin-note" hidden>在原点，切平面水平，所有方向的坡度都是 0，因此没有唯一的最陡方向。此时以 +w 轴为选定方向的角度参考。</p>
        </section>
      </div>
    </main>`

  const get = id => root.querySelector('#' + id)
  const stage = get('stage')
  const comparison = createComparison(get('top-plot'), get('section-plot'))
  try {
    scene = createScene(stage, layers)
  } catch (error) {
    console.error(error)
    stage.textContent = '此浏览器无法初始化 WebGL 2。你仍然可以调整参数并查看实时计算。'
    stage.classList.add('scene-unavailable')
  }

  function setView(next) {
    view = next
    scene?.setView(view, values())
    for (const button of root.querySelectorAll('[data-view]')) {
      button.setAttribute('aria-pressed', button.dataset.view === view)
    }
  }

  function refreshLayers() {
    const visible = selectedLayers()
    for (const box of root.querySelectorAll('[data-layer]')) box.checked = visible.has(box.dataset.layer)
    get('surface-toggle').checked = visible.has('surface')
    scene?.setLayers([...visible])
  }

  function showMode() {
    const lesson = lessons[activeLesson]
    const canProbe = !guided || activeLesson === 5
    const showsTriangle = !guided || lesson.compare
    get('guided-mode').setAttribute('aria-pressed', guided)
    get('free-mode').setAttribute('aria-pressed', !guided)
    get('lesson').hidden = !guided
    get('lesson-term').textContent = lesson.term
    get('lesson-title').textContent = lesson.title
    get('lesson-hint').textContent = lesson.hint
    get('previous-lesson').disabled = activeLesson === 0
    get('next-lesson').disabled = activeLesson === lessons.length - 1
    for (const button of root.querySelectorAll('[data-lesson]')) {
      if (Number(button.dataset.lesson) === activeLesson) button.setAttribute('aria-current', 'step')
      else button.removeAttribute('aria-current')
    }
    for (const [id, hidden] of Object.entries({
      comparison: !guided || !lesson.compare,
      'point-guide': guided && activeLesson === 6,
      'triangle-panel': !showsTriangle,
      'probe-controls': !canProbe,
      'descent-controls': guided && activeLesson !== 6,
      'lesson-readings': !guided,
      'free-readings': guided,
      'full-explanation': guided,
      'surface-tool': !guided || activeLesson !== 2,
      'norm-tool': !guided || activeLesson !== 4,
    })) get(id).hidden = hidden
    for (const card of root.querySelectorAll('[data-point]')) {
      const key = card.dataset.point
      card.hidden = guided && !showsTriangle && (key !== 'p' && (key !== 'p-lifted' || activeLesson === 3))
    }
    get('layers-card').open = !guided
    highlight = false
    get('highlight-norm').setAttribute('aria-pressed', false)
    refreshLayers()
    update()
    scene?.setHighlight(false)
    setView(guided ? lesson.view : 'perspective')
  }

  function changeLesson(index) {
    activeLesson = index
    showMode()
    get('lesson-title').focus({ preventScroll: true })
  }

  function toggleLayer(id, show) {
    const selected = selectedLayers()
    if (show) selected.add(id)
    else selected.delete(id)
    refreshLayers()
    update()
  }

  function update() {
    const m = values()
    const descent = lastStep ?? m.descent
    scene?.update(m, descent)
    if (guided && lessons[activeLesson].compare) {
      comparison.update(m, activeLesson === 4 ? 0 : state.angle, highlight, selectedLayers(), activeLesson === 5)
    }
    for (const button of root.querySelectorAll('[data-angle]')) {
      button.disabled = !m.unit
      const angle = Number(button.dataset.angle)
      button.setAttribute('aria-pressed', Boolean(m.unit) && (
        angle === state.angle || (angle > 0 && angle === -state.angle)
      ))
    }

    get('max-slope').textContent = `‖∇J‖ = ${format(m.norm)}`
    get('unit-length').textContent = `√(1 + ‖∇J‖²) = ${format(Math.hypot(1, m.norm))}`
    get('origin-note').hidden = Boolean(m.unit)
    const coordinates = {
      p: [m.w, m.b],
      q: m.endpoint,
      'p-lifted': [m.w, m.b, m.loss],
      h: [...m.endpoint, m.loss],
      s: [...m.endpoint, m.loss + m.rise],
    }
    for (const [key, coordinate] of Object.entries(coordinates)) {
      get('point-' + key).textContent = tuple(coordinate)
    }
    get('triangle-run').textContent = format(m.distance)
    get('triangle-rise').textContent = format(m.rise)
    get('triangle-length').textContent = format(m.length)
    get('triangle-slope').textContent = m.distance
      ? `当前坡度 = 垂直变化 ÷ 水平距离 = ${format(m.rise)} ÷ ${format(m.distance)} ≈ ${format(m.slope)}`
      : `水平距离为 0，P′、H 和 S 重合，坡度的除法无定义。方向导数 ∇J · u = ${format(m.slope)}。`
    get('step-status').textContent = lastStep
      ? `第 ${stepCount} 步 · J：${format(lastStep.fromLoss)} → ${format(lastStep.toLoss)}（ΔJ = ${format(lastStep.actualChange)}）`
      : 'Pₙ₊₁ = Pₙ − η∇J(Pₙ)'

    const rows = [
      ['梯度 ∇J', tuple(m.gradient)],
      ['梯度范数 ‖∇J‖', format(m.norm)],
      ['方向导数 ∇J · u', format(m.slope)],
      ['下一步 Pₙ₊₁ · 损失', `${tuple(m.next)} · ${format(m.nextLoss)}`],
    ]
    const extraRows = [
      ['切平面 T(W, B)', `${format(m.loss)} + (${format(m.gradient[0])})(W − (${format(m.w)})) + (${format(m.gradient[1])})(B − (${format(m.b)}))`, 'equation-row'],
      ['负梯度 −∇J', tuple(m.negative)],
      ['单位梯度 ĝ', m.unit ? tuple(m.unit) : '未定义'],
      ['最陡上升仰角', `${format(m.maxInclination)}°`],
      ['方向 u · 从 +w 轴量起', `${tuple(m.direction)} · ${format(m.bearing) === '360' ? '0' : format(m.bearing)}°`],
      ['水平位移 Δ(w, b)', tuple(m.delta)],
      ['切线仰角 arctan(∇J · u)', `${format(m.inclination)}°`],
      ['曲面实际变化 J(Q) − J(P)', format(m.endpointLoss - m.loss)],
      ['下一步位移 −η∇J', tuple(m.step)],
    ]
    get('readings').innerHTML = renderRows(rows)
    get('extra-readings').innerHTML = renderRows(extraRows)
    if (guided) updateLessonReadings(m, descent)
  }

  function updateLessonReadings(m, descent) {
    const gradientRow = ['梯度 ∇J = (∂J/∂w, ∂J/∂b)', tuple(m.gradient)]
    const normRow = ['梯度范数 ‖∇J‖', format(m.norm), highlight ? 'norm-active' : '']
    const unitRow = ['单位梯度 ĝ · 长度', m.unit ? `${tuple(m.unit)} · 1` : '零梯度时未定义']
    let rows
    let note = ''
    switch (activeLesson) {
      case 0:
        rows = [['参数点 P', tuple(m.parameter)], ['曲面点 P′', tuple([...m.parameter, m.loss])], ['损失高度 J(P)', format(m.loss)]]
        break
      case 1:
        rows = [
          ['w 切线的坡度 ∂J/∂w', format(m.gradient[0]), 'cross-w'],
          ['b 切线的坡度 ∂J/∂b', format(m.gradient[1]), 'cross-b'], gradientRow,
        ]
        note = '沿每条轴的正方向水平走 1，竖直箭头给出带符号的高度变化。用正视观察 w–J，用侧视观察 b–J。'
        break
      case 2: {
        const dw = 0.5
        const predicted = tangentHeight(m, dw, 0)
        const actual = lossAt(m.w + dw, m.b)
        rows = [
          ['P′ 的共同高度 J(P)', format(m.loss)],
          ['沿 +w 走 0.5 · 切平面高度', format(predicted)],
          ['同一位置 · 曲面实际高度', format(actual)],
          ['曲面高度 − 切平面高度', format(actual - predicted)],
        ]
        note = '两者的高度差等于水平位移长度的平方。把位移缩小，误差会更快地缩小。'
        break
      }
      case 3:
        rows = [
          ['参数向量 OP · 长度', `${tuple(m.parameter)} · ${format(Math.hypot(...m.parameter))}`],
          gradientRow, ['负梯度 −∇J · 长度', `${tuple(m.negative)} · ${format(m.norm)}`], normRow, unitRow,
        ]
        note = m.unit ? '俯视时，单位梯度的圆环标出从 P 走 1 个单位的位置。' : 'P 位于原点，梯度和负梯度的长度都是 0。'
        break
      case 4:
        rows = [
          normRow, unitRow, ['水平移动距离 d', '1'],
          ['竖直变化 ΔJₜₐₙ', format(m.rise), highlight ? 'norm-active' : ''],
          ['最大坡度 ΔJₜₐₙ / 1', format(m.slope), highlight ? 'norm-active' : ''],
          ['斜边 |P′S|', format(m.length)],
        ]
        note = m.unit
          ? '方向导数是梯度在探测方向上的带符号投影。两者同向时，投影长度就是整个梯度的长度。斜边 P′S 的地面投影是 P → Q，长度为 1。'
          : '原点的切平面是水平的。所有方向的坡度都是 0，此处沿 +w 取一个单位的水平位移。'
        break
      case 5:
        rows = [
          normRow, ['cos θ', m.unit ? format(Math.abs(state.angle) === 90 ? 0 : Math.cos(state.angle * Math.PI / 180)) : '无梯度方向'],
          ['方向导数 ∇J · u', format(m.slope)], ['水平移动距离 d', format(m.distance)],
          ['垂直变化 d × (∇J · u)', format(m.rise)],
        ]
        note = m.unit ? '方向导数 = ‖∇J‖ cos θ。转动 u 只改变 cos θ，梯度范数保持固定。'
          : '梯度为零，方向导数始终为 0。此时角度从 +w 轴量起。'
        break
      case 6:
        rows = [
          ['这一步的梯度范数 ‖∇J‖', format(descent.norm)],
          ['学习率 η', format(descent.rate)],
          ['更新向量 −η∇J', tuple(descent.vector)],
          ['实际移动距离 η‖∇J‖', format(descent.distance)],
          ['P₀ · 原损失', `${tuple(descent.from)} · ${format(descent.fromLoss)}`],
          ['P₁ · 新损失', `${tuple(descent.to)} · ${format(descent.toLoss)}`],
          ['切平面预测 ΔJ', format(descent.predictedChange)],
          ['曲面实际 ΔJ', format(descent.actualChange)],
        ]
        note = lastStep ? `图中显示刚执行的第 ${stepCount} 步。继续执行将从 P₁ 出发。`
          : '蓝色箭头是参数位移，蓝色曲线是实际损失，琥珀色虚线是切平面预测。执行一步即可应用这次更新。'
        break
    }
    get('lesson-values').innerHTML = renderRows(rows)
    get('lesson-note').textContent = note
    get('lesson-note').hidden = !note
    get('top-description').textContent = activeLesson === 4
      ? '洋红色箭头是梯度。青色 P → Q 是斜边的水平投影，圆环标出单位梯度的终点。'
      : '洋红色箭头是固定的梯度，青色箭头是可旋转的探测方向。'
  }

  function sync(key) {
    get(key).value = state[key]
    get(key + '-number').value = Number(state[key].toPrecision(10))
  }

  function change(key, value, syncNumber = true) {
    state[key] = value
    if (key === 'w' || key === 'b') {
      stepCount = 0
      lastStep = null
    }
    if (key === 'rate' && guided && activeLesson === 6) lastStep = null
    if (syncNumber) sync(key)
    else get(key).value = value
    update()
  }

  for (const [key, [, min, max]] of Object.entries(controls)) {
    const slider = get(key)
    const number = get(key + '-number')
    slider.addEventListener('input', () => change(key, slider.valueAsNumber))
    number.addEventListener('input', () => {
      const value = number.valueAsNumber
      if (Number.isFinite(value) && value >= min && value <= max) change(key, value, false)
    })
    number.addEventListener('change', () => {
      const value = number.valueAsNumber
      if (Number.isFinite(value)) {
        const clamped = Math.max(min, Math.min(max, value))
        if (clamped !== state[key]) change(key, clamped)
      }
      sync(key)
    })
  }

  for (const button of root.querySelectorAll('[data-view]')) {
    button.addEventListener('click', () => setView(button.dataset.view))
  }
  get('fit-view').addEventListener('click', () => scene?.fit())
  for (const button of root.querySelectorAll('[data-lesson]')) {
    button.addEventListener('click', () => changeLesson(Number(button.dataset.lesson)))
  }
  get('previous-lesson').addEventListener('click', () => changeLesson(activeLesson - 1))
  get('next-lesson').addEventListener('click', () => changeLesson(activeLesson + 1))
  get('guided-mode').addEventListener('click', () => {
    if (guided) return
    guided = true
    showMode()
  })
  get('free-mode').addEventListener('click', () => {
    if (!guided) return
    guided = false
    showMode()
  })
  get('surface-toggle').addEventListener('change', event => toggleLayer('surface', event.target.checked))
  get('highlight-norm').addEventListener('click', event => {
    highlight = !highlight
    event.currentTarget.setAttribute('aria-pressed', highlight)
    const m = values()
    scene?.setHighlight(highlight)
    comparison.update(m, 0, highlight, selectedLayers(), false)
    updateLessonReadings(m, m.descent)
  })
  for (const button of root.querySelectorAll('[data-angle]')) {
    button.addEventListener('click', () => change('angle', Number(button.dataset.angle)))
  }
  for (const checkbox of root.querySelectorAll('[data-layer]')) {
    checkbox.addEventListener('change', () => toggleLayer(checkbox.dataset.layer, checkbox.checked))
  }
  get('reset').addEventListener('click', () => {
    Object.assign(state, DEFAULTS)
    Object.keys(controls).forEach(sync)
    stepCount = 0
    lastStep = null
    const selected = selectedLayers()
    selected.clear()
    for (const id of guided ? lessons[activeLesson].layers : explorationLayers) selected.add(id)
    showMode()
  })
  get('step').addEventListener('click', () => {
    const m = evaluate(state)
    const [w, b] = m.next
    Object.assign(state, { w, b })
    stepCount += 1
    lastStep = m.descent
    sync('w')
    sync('b')
    update()
  })

  showMode()
}
