import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

const BOARD_WIDTH = 28
const BOARD_HEIGHT = 20
const FOOD_COUNT = 5

type Point = { x: number; y: number }
type Direction = 'up' | 'down' | 'left' | 'right'
type Difficulty = 'casual' | 'competitive' | 'insane'
type GameStatus = 'idle' | 'countdown' | 'playing' | 'paused' | 'finished'
type RacerId = 'player' | 'volt' | 'nova' | 'byte'

type Racer = {
  id: RacerId
  name: string
  color: string
  direction: Direction
  snake: Point[]
  score: number
  crashes: number
}

type Food = Point & {
  id: number
  kind: 'berry' | 'gold'
}

type GameState = {
  racers: Racer[]
  foods: Food[]
  elapsed: number
  winner: RacerId | null
}

const directionVectors: Record<Direction, Point> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
}

const oppositeDirections: Record<Direction, Direction> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
}

const racerProfiles: Array<Pick<Racer, 'id' | 'name' | 'color'>> = [
  { id: 'player', name: 'You', color: '#c8ff3d' },
  { id: 'volt', name: 'Volt', color: '#8b7cff' },
  { id: 'nova', name: 'Nova', color: '#ff5da2' },
  { id: 'byte', name: 'Byte', color: '#38d9ff' },
]

const spawnPoints: Record<RacerId, { head: Point; direction: Direction }> = {
  player: { head: { x: 5, y: 5 }, direction: 'right' },
  volt: { head: { x: 22, y: 5 }, direction: 'left' },
  nova: { head: { x: 5, y: 14 }, direction: 'right' },
  byte: { head: { x: 22, y: 14 }, direction: 'left' },
}

function buildSnake(head: Point, direction: Direction): Point[] {
  const vector = directionVectors[oppositeDirections[direction]]
  return Array.from({ length: 4 }, (_, index) => ({
    x: head.x + vector.x * index,
    y: head.y + vector.y * index,
  }))
}

function createRacers(): Racer[] {
  return racerProfiles.map((profile) => {
    const spawn = spawnPoints[profile.id]
    return {
      ...profile,
      direction: spawn.direction,
      snake: buildSnake(spawn.head, spawn.direction),
      score: 0,
      crashes: 0,
    }
  })
}

function pointKey(point: Point) {
  return `${point.x},${point.y}`
}

function randomPoint(blocked: Set<string>): Point {
  for (let attempt = 0; attempt < 300; attempt += 1) {
    const point = {
      x: 1 + Math.floor(Math.random() * (BOARD_WIDTH - 2)),
      y: 1 + Math.floor(Math.random() * (BOARD_HEIGHT - 2)),
    }
    if (!blocked.has(pointKey(point))) return point
  }
  return { x: Math.floor(BOARD_WIDTH / 2), y: Math.floor(BOARD_HEIGHT / 2) }
}

function createFoods(racers: Racer[], existing: Food[] = []): Food[] {
  const blocked = new Set(racers.flatMap((racer) => racer.snake.map(pointKey)))
  existing.forEach((food) => blocked.add(pointKey(food)))
  const foods = [...existing]

  while (foods.length < FOOD_COUNT) {
    const point = randomPoint(blocked)
    blocked.add(pointKey(point))
    foods.push({
      ...point,
      id: Date.now() + Math.random(),
      kind: Math.random() < 0.16 ? 'gold' : 'berry',
    })
  }

  return foods
}

function createGame(): GameState {
  const racers = createRacers()
  return {
    racers,
    foods: createFoods(racers),
    elapsed: 0,
    winner: null,
  }
}

function isInside(point: Point) {
  return (
    point.x >= 0 &&
    point.x < BOARD_WIDTH &&
    point.y >= 0 &&
    point.y < BOARD_HEIGHT
  )
}

function nextPoint(point: Point, direction: Direction): Point {
  const vector = directionVectors[direction]
  return { x: point.x + vector.x, y: point.y + vector.y }
}

function chooseBotDirection(
  racer: Racer,
  foods: Food[],
  occupied: Set<string>,
  difficulty: Difficulty,
): Direction {
  const head = racer.snake[0]
  const target = foods.reduce((closest, food) => {
    const distance = Math.abs(food.x - head.x) + Math.abs(food.y - head.y)
    const closestDistance =
      Math.abs(closest.x - head.x) + Math.abs(closest.y - head.y)
    return distance < closestDistance ? food : closest
  }, foods[0])

  const choices = (Object.keys(directionVectors) as Direction[])
    .filter((direction) => direction !== oppositeDirections[racer.direction])
    .map((direction) => {
      const point = nextPoint(head, direction)
      const safe = isInside(point) && !occupied.has(pointKey(point))
      const distance = Math.abs(target.x - point.x) + Math.abs(target.y - point.y)
      const wallRisk =
        point.x === 0 ||
        point.y === 0 ||
        point.x === BOARD_WIDTH - 1 ||
        point.y === BOARD_HEIGHT - 1
      return { direction, safe, distance, wallRisk }
    })
    .filter((choice) => choice.safe)
    .sort(
      (a, b) =>
        a.distance - b.distance + Number(a.wallRisk) - Number(b.wallRisk),
    )

  if (choices.length === 0) return racer.direction

  const errorRate =
    difficulty === 'casual' ? 0.38 : difficulty === 'competitive' ? 0.18 : 0.04
  if (choices.length > 1 && Math.random() < errorRate) {
    return choices[1].direction
  }
  return choices[0].direction
}

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return `${minutes}:${String(seconds % 60).padStart(2, '0')}`
}

function App() {
  const [difficulty, setDifficulty] = useState<Difficulty>('competitive')
  const [targetScore, setTargetScore] = useState(100)
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [status, setStatus] = useState<GameStatus>('idle')
  const [countdown, setCountdown] = useState(3)
  const [game, setGame] = useState<GameState>(createGame)
  const [bestScore, setBestScore] = useState(() =>
    Number(localStorage.getItem('snake-race-best') ?? 0),
  )
  const playerDirection = useRef<Direction>('right')
  const audioContext = useRef<AudioContext | null>(null)

  const playTone = useCallback(
    (frequency: number, duration = 0.08) => {
      if (!soundEnabled) return
      const context = audioContext.current ?? new AudioContext()
      audioContext.current = context
      const oscillator = context.createOscillator()
      const gain = context.createGain()
      oscillator.type = 'square'
      oscillator.frequency.value = frequency
      gain.gain.setValueAtTime(0.035, context.currentTime)
      gain.gain.exponentialRampToValueAtTime(
        0.0001,
        context.currentTime + duration,
      )
      oscillator.connect(gain)
      gain.connect(context.destination)
      oscillator.start()
      oscillator.stop(context.currentTime + duration)
    },
    [soundEnabled],
  )

  const changeDirection = useCallback((direction: Direction) => {
    if (direction !== oppositeDirections[playerDirection.current]) {
      playerDirection.current = direction
    }
  }, [])

  const startRace = useCallback(() => {
    const nextGame = createGame()
    setGame(nextGame)
    playerDirection.current = 'right'
    setCountdown(3)
    setStatus('countdown')
    playTone(520, 0.1)
  }, [playTone])

  useEffect(() => {
    if (status !== 'countdown') return
    const timer = window.setTimeout(() => {
      if (countdown <= 1) {
        setStatus('playing')
        playTone(760, 0.16)
      } else {
        setCountdown((value) => value - 1)
        playTone(520, 0.08)
      }
    }, 750)
    return () => window.clearTimeout(timer)
  }, [countdown, playTone, status])

  useEffect(() => {
    if (status !== 'playing') return
    const tickRate =
      difficulty === 'casual' ? 155 : difficulty === 'competitive' ? 118 : 88

    const timer = window.setInterval(() => {
      setGame((current) => {
        const occupied = new Set(
          current.racers.flatMap((racer) => racer.snake.map(pointKey)),
        )
        const claimedFoods = new Set<number>()
        const racers = current.racers.map((racer) => {
          const chosenDirection =
            racer.id === 'player'
              ? playerDirection.current
              : chooseBotDirection(
                  racer,
                  current.foods,
                  occupied,
                  difficulty,
                )
          const head = nextPoint(racer.snake[0], chosenDirection)
          const hitSomething =
            !isInside(head) ||
            current.racers.some((otherRacer) =>
              otherRacer.snake.some(
                (segment, index) =>
                  pointKey(segment) === pointKey(head) &&
                  !(otherRacer.id === racer.id && index === racer.snake.length - 1),
              ),
            )

          if (hitSomething) {
            const spawn = spawnPoints[racer.id]
            if (racer.id === 'player') playerDirection.current = spawn.direction
            return {
              ...racer,
              direction: spawn.direction,
              snake: buildSnake(spawn.head, spawn.direction),
              score: Math.max(0, racer.score - 10),
              crashes: racer.crashes + 1,
            }
          }

          const food = current.foods.find(
            (item) =>
              !claimedFoods.has(item.id) && pointKey(item) === pointKey(head),
          )
          if (food) claimedFoods.add(food.id)
          const snake = food
            ? [head, ...racer.snake]
            : [head, ...racer.snake.slice(0, -1)]

          return {
            ...racer,
            direction: chosenDirection,
            snake,
            score: racer.score + (food ? (food.kind === 'gold' ? 25 : 10) : 0),
          }
        })
        const remainingFoods = current.foods.filter(
          (food) => !claimedFoods.has(food.id),
        )

        return {
          ...current,
          racers,
          foods: createFoods(racers, remainingFoods),
          elapsed: current.elapsed + 1,
        }
      })
    }, tickRate)

    return () => window.clearInterval(timer)
  }, [difficulty, status])

  useEffect(() => {
    if (status !== 'playing') return
    const winner = game.racers.find((racer) => racer.score >= targetScore)
    if (!winner) return
    setGame((current) => ({ ...current, winner: winner.id }))
    setStatus('finished')
    playTone(winner.id === 'player' ? 900 : 240, 0.35)
  }, [game.racers, playTone, status, targetScore])

  useEffect(() => {
    const playerScore =
      game.racers.find((racer) => racer.id === 'player')?.score ?? 0
    if (playerScore <= bestScore) return
    setBestScore(playerScore)
    localStorage.setItem('snake-race-best', String(playerScore))
  }, [bestScore, game.racers])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const keyMap: Record<string, Direction | undefined> = {
        ArrowUp: 'up',
        w: 'up',
        ArrowDown: 'down',
        s: 'down',
        ArrowLeft: 'left',
        a: 'left',
        ArrowRight: 'right',
        d: 'right',
      }
      const direction = keyMap[event.key]
      if (direction) {
        event.preventDefault()
        changeDirection(direction)
      }
      if (event.code === 'Space') {
        event.preventDefault()
        setStatus((current) =>
          current === 'playing'
            ? 'paused'
            : current === 'paused'
              ? 'playing'
              : current,
        )
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [changeDirection])

  const standings = useMemo(
    () =>
      [...game.racers].sort(
        (a, b) => b.score - a.score || a.crashes - b.crashes,
      ),
    [game.racers],
  )
  const player = game.racers.find((racer) => racer.id === 'player')!
  const winner = game.racers.find((racer) => racer.id === game.winner)
  const progress = Math.min(100, Math.round((player.score / targetScore) * 100))

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="Snake Race home">
          <span className="brand-mark" aria-hidden="true">
            <span />
            <span />
            <span />
          </span>
          <span>
            SNAKE<span>RACE</span>
          </span>
        </a>
        <div className="topbar-meta">
          <div className="best-stat">
            <span>Personal best</span>
            <strong>{bestScore.toString().padStart(3, '0')}</strong>
          </div>
          <button
            className="icon-button"
            type="button"
            onClick={() => setSoundEnabled((value) => !value)}
            aria-label={soundEnabled ? 'Mute sound' : 'Enable sound'}
            title={soundEnabled ? 'Mute sound' : 'Enable sound'}
          >
            {soundEnabled ? '♪' : '×'}
          </button>
        </div>
      </header>

      <section className="hero-row">
        <div>
          <p className="eyebrow">
            <span /> Live circuit 04
          </p>
          <h1>
            Outrun. Outgrow. <em>Outlast.</em>
          </h1>
          <p className="hero-copy">
            A high-speed battle for the grid. Eat fast, block smarter, and be
            the first snake to reach the target.
          </p>
        </div>
        <div className="live-card">
          <span className="live-pulse" />
          <div>
            <strong>4 racers ready</strong>
            <span>Arcade matchmaking</span>
          </div>
        </div>
      </section>

      <section className="game-layout" aria-label="Snake Race game">
        <aside className="control-panel">
          <div className="panel-heading">
            <span className="step-number">01</span>
            <div>
              <p>Race setup</p>
              <h2>Choose your pace</h2>
            </div>
          </div>

          <fieldset>
            <legend>Difficulty</legend>
            <div className="segmented-control">
              {(['casual', 'competitive', 'insane'] as Difficulty[]).map(
                (option) => (
                  <button
                    type="button"
                    key={option}
                    className={difficulty === option ? 'active' : ''}
                    onClick={() => setDifficulty(option)}
                    disabled={status === 'playing' || status === 'countdown'}
                  >
                    {option}
                  </button>
                ),
              )}
            </div>
          </fieldset>

          <fieldset>
            <legend>Winning score</legend>
            <div className="score-options">
              {[75, 100, 150].map((score) => (
                <button
                  type="button"
                  key={score}
                  className={targetScore === score ? 'active' : ''}
                  onClick={() => setTargetScore(score)}
                  disabled={status === 'playing' || status === 'countdown'}
                >
                  <strong>{score}</strong>
                  <span>
                    {score === 75
                      ? 'Sprint'
                      : score === 100
                        ? 'Classic'
                        : 'Endurance'}
                  </span>
                </button>
              ))}
            </div>
          </fieldset>

          <div className="control-tip">
            <span className="key-group">
              <kbd>W</kbd>
              <kbd>A</kbd>
              <kbd>S</kbd>
              <kbd>D</kbd>
            </span>
            <p>
              <strong>Steer your snake</strong>
              <span>Arrows work too</span>
            </p>
          </div>

          <button className="race-button" type="button" onClick={startRace}>
            <span>{status === 'idle' ? 'Start race' : 'Race again'}</span>
            <span aria-hidden="true">→</span>
          </button>
        </aside>

        <div className="arena-column">
          <div className="arena-toolbar">
            <div className="round-label">
              <span>Race</span>
              <strong>Grid 04 / Neo Circuit</strong>
            </div>
            <div className="race-stats">
              <p>
                <span>Time</span>
                <strong>{formatTime(Math.floor(game.elapsed / 8))}</strong>
              </p>
              <p>
                <span>Goal</span>
                <strong>{targetScore} pts</strong>
              </p>
              <button
                type="button"
                className="pause-button"
                disabled={status !== 'playing' && status !== 'paused'}
                onClick={() =>
                  setStatus((current) =>
                    current === 'playing' ? 'paused' : 'playing',
                  )
                }
              >
                {status === 'paused' ? 'Resume' : 'Pause'}
              </button>
            </div>
          </div>

          <div className="arena-frame">
            <div className="corner corner-one" />
            <div className="corner corner-two" />
            <div className="game-grid">
              <span className="track-label label-a">A</span>
              <span className="track-label label-b">B</span>
              {game.foods.map((food) => (
                <span
                  className={`food ${food.kind}`}
                  key={food.id}
                  style={{
                    left: `${(food.x / BOARD_WIDTH) * 100}%`,
                    top: `${(food.y / BOARD_HEIGHT) * 100}%`,
                  }}
                />
              ))}
              {game.racers.flatMap((racer) =>
                racer.snake.map((segment, index) => (
                  <span
                    className={`snake-segment ${index === 0 ? 'head' : ''}`}
                    key={`${racer.id}-${index}`}
                    style={
                      {
                        '--snake-color': racer.color,
                        left: `${(segment.x / BOARD_WIDTH) * 100}%`,
                        top: `${(segment.y / BOARD_HEIGHT) * 100}%`,
                      } as React.CSSProperties
                    }
                  >
                    {index === 0 && <i />}
                  </span>
                )),
              )}

              {status === 'idle' && (
                <div className="arena-overlay">
                  <span className="overlay-kicker">Circuit loaded</span>
                  <strong>Ready to race?</strong>
                  <p>Choose your settings and hit start.</p>
                </div>
              )}
              {status === 'countdown' && (
                <div className="arena-overlay countdown">
                  <span>Race begins in</span>
                  <strong>{countdown}</strong>
                </div>
              )}
              {status === 'paused' && (
                <div className="arena-overlay">
                  <span className="overlay-kicker">Pit stop</span>
                  <strong>Race paused</strong>
                  <button type="button" onClick={() => setStatus('playing')}>
                    Resume race
                  </button>
                </div>
              )}
              {status === 'finished' && (
                <div className="arena-overlay finish-overlay">
                  <span className="overlay-kicker">
                    {winner?.id === 'player' ? 'Victory' : 'Final result'}
                  </span>
                  <strong>
                    {winner?.id === 'player'
                      ? 'You own the grid.'
                      : `${winner?.name} takes it.`}
                  </strong>
                  <p>
                    {winner?.score} points · {winner?.crashes} crashes
                  </p>
                  <button type="button" onClick={startRace}>
                    Run it back
                  </button>
                </div>
              )}
            </div>
            <div className="arena-footer">
              <p>
                <span className="berry-dot" /> Berry <strong>+10</strong>
              </p>
              <p>
                <span className="gold-dot" /> Gold core <strong>+25</strong>
              </p>
              <p className="arena-rule">
                Crash penalty <strong>−10</strong>
              </p>
            </div>
          </div>

          <div className="mobile-controls" aria-label="Touch controls">
            <button
              type="button"
              onClick={() => changeDirection('left')}
              aria-label="Turn left"
            >
              ←
            </button>
            <div>
              <button
                type="button"
                onClick={() => changeDirection('up')}
                aria-label="Turn up"
              >
                ↑
              </button>
              <button
                type="button"
                onClick={() => changeDirection('down')}
                aria-label="Turn down"
              >
                ↓
              </button>
            </div>
            <button
              type="button"
              onClick={() => changeDirection('right')}
              aria-label="Turn right"
            >
              →
            </button>
          </div>
        </div>

        <aside className="leaderboard-panel">
          <div className="panel-heading compact">
            <span className="step-number">02</span>
            <div>
              <p>Live telemetry</p>
              <h2>Standings</h2>
            </div>
          </div>

          <div className="standings" aria-live="polite">
            {standings.map((racer, index) => (
              <div
                className={`racer-row ${racer.id === 'player' ? 'is-player' : ''}`}
                key={racer.id}
              >
                <span className="rank">{String(index + 1).padStart(2, '0')}</span>
                <span
                  className="racer-swatch"
                  style={{ background: racer.color }}
                />
                <span className="racer-name">
                  <strong>{racer.name}</strong>
                  <small>
                    {racer.crashes} crash{racer.crashes === 1 ? '' : 'es'}
                  </small>
                </span>
                <strong className="racer-score">{racer.score}</strong>
              </div>
            ))}
          </div>

          <div className="progress-card">
            <div>
              <span>Your progress</span>
              <strong>{progress}%</strong>
            </div>
            <div className="progress-track">
              <span style={{ width: `${progress}%` }} />
            </div>
            <p>{Math.max(0, targetScore - player.score)} points to the finish</p>
          </div>

          <div className="race-note">
            <span>!</span>
            <p>
              <strong>Pro tip</strong>
              Cut across a rival’s path to force a crash—but watch your tail.
            </p>
          </div>
        </aside>
      </section>

      <footer>
        <p>
          Snake Race <span>·</span> Built for the fastest line.
        </p>
        <p>
          <span className="status-dot" /> All systems operational
        </p>
      </footer>
    </main>
  )
}

export default App
