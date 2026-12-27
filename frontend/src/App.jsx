import { useCallback, useEffect, useRef, useState } from 'react'
import './App.css'
import { aggregatePlayerScorecard, mergeDeliveryHistory } from './scoreAggregation.js'

const API = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? window.location.origin : 'http://localhost:4000')

const WS = import.meta.env.VITE_WS_URL || (import.meta.env.PROD ? window.location.origin.replace(/^http/, 'ws') : 'ws://localhost:4000')

function formatOvers(legalBalls) {
  const balls = Number(legalBalls) || 0
  return `${Math.floor(balls / 6)}.${balls % 6}`
}

function calculateRunRate(runs, legalBalls) {
  const safeRuns = Number(runs) || 0
  const safeBalls = Number(legalBalls) || 0
  return safeBalls ? ((safeRuns * 6) / safeBalls).toFixed(2) : '0.00'
}

function formatChatTime(value) {
  if (!value) return ''
  const date = new Date(value)
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function Brand({ onClick }) {
  return (
    <button className="brand" onClick={onClick} aria-label="Go to match centre">
      <span className="brand-mark">K</span>
      <span>Krikbuzz <b>Live</b></span>
    </button>
  )
}

function TopNav({ auth, view, setView, logout, wsStatus }) {
  return (
    <header className="topbar">
      <div className="topbar-inner">
        <Brand onClick={() => setView(auth ? 'match' : 'home')} />
        <nav className="main-nav" aria-label="Primary navigation">
          <button className={view === 'match' ? 'nav-active' : ''} onClick={() => setView('match')}>Match centre</button>
          <button className={view === 'leaderboard' ? 'nav-active' : ''} onClick={() => setView('leaderboard')}>Leaderboard</button>
          {auth?.user?.role === 'admin' && (
            <button className={view === 'admin' ? 'nav-active' : ''} onClick={() => setView('admin')}>Admin</button>
          )}
        </nav>
        <div className="nav-actions">
          <span className={`connection-pill ${wsStatus}`} role="status" aria-live="polite">
            <i aria-hidden="true"></i>
            {wsStatus === 'connected' ? 'Live' : wsStatus === 'reconnecting' ? 'Reconnecting' : 'Connecting'}
          </span>
          {auth ? (
            <>
              <span className="user-chip" title={auth.user.email}>
                <span>{auth.user.name?.charAt(0)?.toUpperCase() || 'F'}</span>
                <b>{auth.user.name}</b>
              </span>
              <button className="nav-button" onClick={logout}>Log out</button>
            </>
          ) : (
            <>
              <button className="nav-button" onClick={() => setView('login')}>Log in</button>
              <button className="nav-primary" onClick={() => setView('signup')}>Join now</button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

function MatchHero({ match, active, balls, latestBall, cycleStatus }) {
  const { batting } = aggregatePlayerScorecard(
    balls,
    match.cycle?.id,
    active?.innings_number || 1
  )
  const topBatter = [...batting].sort((a, b) => b.runs - a.runs)[0]
  const latestBowler = latestBall?.bowler || null
  const latestBatter = latestBall?.batter || topBatter?.name || null

  return (
    <section className="match-hero">
      <div className="match-kicker">
        <span className={cycleStatus === 'LIVE' ? 'live-badge' : 'completed-badge'}>
          {cycleStatus === 'LIVE' ? <><i></i> LIVE</> : 'COMPLETED'}
        </span>
        <span>T20 · Match {match.cycle?.cycle_number ? `#${match.cycle.cycle_number}` : 'demo'}</span>
      </div>

      <div className="hero-teams">
        <div className="team-block team-india">
          <span className="team-logo">IND</span>
          <div>
            <p>India</p>
            <small>Batting side</small>
          </div>
        </div>

        <div className="hero-score">
          <strong>{active?.runs ?? 0}<span>/{active?.wickets ?? 0}</span></strong>
          <div className="score-details">
            <b>{active ? `${formatOvers(active.legal_balls)} OVERS` : '— OVERS'}</b>
            <span>RUN RATE <b>{calculateRunRate(active?.runs, active?.legal_balls)}</b></span>
          </div>
        </div>

        <div className="team-block team-australia">
          <div>
            <p>Australia</p>
            <small>Opponent</small>
          </div>
          <span className="team-logo">AUS</span>
        </div>
      </div>

      <div className="hero-meta">
        <div><span>INNINGS</span><b>{active?.innings_number ? `Innings ${active.innings_number}` : '—'}</b></div>
        <div><span>STRIKER</span><b>{latestBatter || '—'}</b></div>
        <div><span>BOWLER</span><b>{latestBowler || '—'}</b></div>
        <div><span>EXTRAS</span><b>{active?.extras ?? 0}</b></div>
      </div>
    </section>
  )
}

function Scorecard({ active, balls, cycleId }) {
  const { batting, bowling } = aggregatePlayerScorecard(
    balls,
    cycleId,
    active?.innings_number || 1
  )

  return (
    <section className="surface scorecard">
      <div className="section-heading">
        <div>
          <span className="section-label">LIVE SCORECARD</span>
          <h2>Innings {active?.innings_number || 1}</h2>
        </div>
        <div className="innings-total">
          <b>{active?.runs ?? 0}/{active?.wickets ?? 0}</b>
          <span>{active ? `${formatOvers(active.legal_balls)} ov` : '—'}</span>
        </div>
      </div>
      <div className="scorecard-grid">
        <div>
          <h3>Batting</h3>
          <div className="stat-table">
            <div className="stat-row stat-head"><span>Player</span><b>R</b><b>B</b><b>4s</b><b>6s</b></div>
            {batting.length ? batting.slice(-5).map((row) => (
              <div className="stat-row" key={row.name}><span>{row.name}</span><b>{row.runs}</b><b>{row.balls}</b><b>{row.fours}</b><b>{row.sixes}</b></div>
            )) : <div className="table-empty">Waiting for the first delivery</div>}
          </div>
        </div>
        <div>
          <h3>Bowling</h3>
          <div className="stat-table">
            <div className="stat-row stat-head"><span>Player</span><b>O</b><b>R</b><b>W</b></div>
            {bowling.length ? bowling.slice(-5).map((row) => (
              <div className="stat-row" key={row.name}><span>{row.name}</span><b>{formatOvers(row.balls)}</b><b>{row.runs}</b><b>{row.wickets}</b></div>
            )) : <div className="table-empty">Waiting for the first delivery</div>}
          </div>
        </div>
      </div>
    </section>
  )
}

function BallTimeline({ balls }) {
  const latestBall = balls.length ? balls[balls.length - 1] : null
  return (
    <section className="surface timeline-panel">
      <div className="section-heading">
        <div><span className="section-label">THIS INNINGS</span><h2>Ball by ball</h2></div>
        {latestBall && <span className="latest-over">Over {latestBall.over_number}.{latestBall.ball_number}</span>}
      </div>
      <div className="ball-timeline" aria-live="polite">
        {balls.length ? [...balls].reverse().slice(0, 8).map((ball) => {
          const wicket = Boolean(ball.wicket)
          const boundary = Number(ball.runs) >= 4
          const dot = Number(ball.runs) === 0 && !wicket && !ball.extras
          const extra = !ball.legal
          const isLatest = Number(ball.seq) === Number(latestBall?.seq)
          return (
            <article className={`delivery ${isLatest ? 'delivery-latest' : ''}`} key={ball.seq}>
              <span className={`delivery-ball ${wicket ? 'wicket' : boundary ? 'boundary' : dot ? 'dot' : extra ? 'extra' : ''}`}>
                {wicket ? 'W' : ball.runs}
              </span>
              <div>
                <b>{ball.over_number}.{ball.ball_number}</b>
                <p>{wicket ? 'Wicket' : extra ? (ball.delivery_type === 'wide' ? 'Wide' : 'No ball') : boundary ? `${ball.runs} runs` : `${ball.runs} run${ball.runs === 1 ? '' : 's'}`}</p>
                <small>{ball.batter || 'Batter'} · {ball.bowler || 'Bowler'}</small>
              </div>
              {isLatest && <em>Latest</em>}
            </article>
          )
        }) : <div className="empty-state">Waiting for the first delivery.</div>}
      </div>
    </section>
  )
}

function CommentaryPanel({ commentary, commentaryUnavailable }) {
  return (
    <section className="surface commentary-panel">
      <div className="section-heading">
        <div><span className="section-label">AI COMMENTARY</span><h2>Live narrative</h2></div>
        <span className="ai-status"><i></i> Stored data</span>
      </div>
      {commentaryUnavailable ? (
        <div className="empty-state">Commentary is unavailable. Stored ball updates continue normally.</div>
      ) : commentary.length ? (
        <div className="commentary-feed">
          {commentary.slice(0, 8).map((item, index) => (
            <article className={index === 0 ? 'commentary-latest' : ''} key={item.id}>
              {index === 0 && <span className="latest-tag">Latest</span>}
              <p>{item.text}</p>
              <small>Ball {item.seq}</small>
            </article>
          ))}
        </div>
      ) : (
        <div className="empty-state">Commentary appears after the next ball.</div>
      )}
    </section>
  )
}

function PredictionPanel({ auth, setView, currentOver, predictionLocked, existingPrediction, prediction, setPrediction, submitPrediction, predictionLoading, predictionError }) {
  if (!auth) {
    return (
      <section className="surface side-panel">
        <div className="section-heading"><div><span className="section-label">FAN GAME</span><h2>Predict the over</h2></div></div>
        <p className="panel-copy">Log in to predict the runs for the next over.</p>
        <button className="lime-button" onClick={() => setView('login')}>Log in to predict</button>
      </section>
    )
  }
  return (
    <section className="surface side-panel prediction-panel">
      <div className="section-heading">
        <div><span className="section-label">FAN GAME</span><h2>Predict the over</h2></div>
        <span className={predictionLocked ? 'status-lock' : 'status-open'}>{predictionLocked ? 'Locked' : 'Open'}</span>
      </div>
      <div className="over-lock">
        <span>Over {currentOver}</span>
        <p>{predictionLocked ? 'Predictions lock when the over begins.' : existingPrediction ? 'Your prediction is already recorded.' : 'Choose a range before the first ball.'}</p>
      </div>
      <form onSubmit={submitPrediction}>
        <div className="bucket-options" role="radiogroup" aria-label="Run bucket">
          {['0-5', '6-10', '11+'].map((bucket) => (
            <label className={prediction.bucket === bucket ? 'selected' : ''} key={bucket}>
              <input type="radio" name="bucket" value={bucket} checked={prediction.bucket === bucket} onChange={() => setPrediction({ ...prediction, bucket })} disabled={predictionLocked || Boolean(existingPrediction)} />
              <b>{bucket}</b>
              <span>runs</span>
            </label>
          ))}
        </div>
        <button className="lime-button" type="submit" disabled={predictionLocked || Boolean(existingPrediction) || predictionLoading}>
          {predictionLocked ? 'Over locked' : existingPrediction ? 'Prediction submitted' : predictionLoading ? 'Submitting...' : 'Lock prediction'}
        </button>
      </form>
      {predictionError && <p className="form-feedback error" role="alert">{predictionError}</p>}
      {existingPrediction && (
        <div className="prediction-result">
          <span>Your pick</span><b>{existingPrediction.bucket}</b>
          <span>{existingPrediction.scored !== null ? `${existingPrediction.scored} points earned` : 'Awaiting over result'}</span>
        </div>
      )}
    </section>
  )
}

function InsightsPanel({ active, balls, cycleId }) {
  const activeBalls = balls.filter((ball) =>
    Number(ball.innings) === Number(active?.innings_number || 1)
    && (cycleId === null || cycleId === undefined || ball.cycle_id === undefined || Number(ball.cycle_id) === Number(cycleId))
  )
  const extras = Number(active?.extras || 0)
  const boundaries = activeBalls.filter((ball) => Number(ball.runs) >= 4).length
  const wickets = activeBalls.filter((ball) => ball.wicket).length
  const dots = activeBalls.filter((ball) => ball.legal && Number(ball.runs) === 0 && !ball.wicket).length

  return (
    <section className="surface insights-panel">
      <div className="section-heading">
        <div><span className="section-label">MATCH INSIGHTS</span><h2>At a glance</h2></div>
      </div>
      <div className="insights-grid">
        <div><span>Run rate</span><b>{calculateRunRate(active?.runs, active?.legal_balls)}</b></div>
        <div><span>Boundaries</span><b>{boundaries}</b></div>
        <div><span>Dots</span><b>{dots}</b></div>
        <div><span>Extras</span><b>{extras}</b></div>
      </div>
      <div className="innings-progress">
        <div><span>Innings progress</span><b>{Math.min(100, Math.round((Number(active?.legal_balls || 0) / 120) * 100))}%</b></div>
        <span className="progress-track"><i style={{ width: `${Math.min(100, Math.round((Number(active?.legal_balls || 0) / 120) * 100))}%` }}></i></span>
        <small>{wickets} wickets in {formatOvers(active?.legal_balls)} overs</small>
      </div>
    </section>
  )
}

function LeaderboardPage({ leaderboard, auth }) {
  const topThree = leaderboard.slice(0, 3)
  const allTied = topThree.length > 1 && topThree.every((fan) => fan.rank === topThree[0].rank)
  const rest = allTied ? leaderboard : leaderboard.slice(3)
  const podiumOrder = [1, 0, 2]

  return (
    <section className="leaderboard-page">
      <header className="surface leaderboard-hero">
        <div className="leaderboard-hero-copy">
          <span className="section-label">TOURNAMENT STANDINGS</span>
          <h1>Fan Leaderboard</h1>
          <p>Compete, predict and climb the rankings.</p>
        </div>
        <div className="trophy-badge" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
            <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
            <path d="M4 22h16" />
            <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
            <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
            <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
          </svg>
        </div>
      </header>

      {leaderboard.length ? (
        <>
          {!allTied && (
            <div className="podium-grid" aria-label="Top 3 fans">
              {podiumOrder.map((idx) => {
                const fan = topThree[idx]
                if (!fan) return null
                const tier = fan.rank === 1 ? 'podium-gold' : fan.rank === 2 ? 'podium-silver' : 'podium-bronze'
                const isCurrent = auth?.user?.id === fan.id
                return (
                  <article className={`surface podium-card ${tier} ${isCurrent ? 'leader-current' : ''}`} key={fan.id}>
                    <span className="podium-rank">#{fan.rank}</span>
                    <span className="podium-avatar">{fan.name?.charAt(0)?.toUpperCase() || 'F'}</span>
                    <h2>{fan.name}{isCurrent ? ' · You' : ''}</h2>
                    <strong>{fan.points}<small> pts</small></strong>
                  </article>
                )
              })}
            </div>
          )}

          {rest.length > 0 && (
            <section className="surface leaderboard-table-card" aria-label="Full rankings">
              <div className="section-heading">
                <div><span className="section-label">ALL CONTENDERS</span><h2>Full Rankings</h2></div>
              </div>
              <div className="leaderboard">
                {rest.map((fan) => (
                  <div className={`leader-row ${auth?.user?.id === fan.id ? 'leader-current' : ''}`} key={fan.id}>
                    <span className="leader-rank">#{fan.rank}</span>
                    <span className="leader-avatar">{fan.name?.charAt(0)?.toUpperCase() || 'F'}</span>
                    <b>{fan.name}{auth?.user?.id === fan.id ? ' · You' : ''}</b>
                    <strong>{fan.points}<small> pts</small></strong>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        <div className="surface side-panel empty-state">No leaderboard scores yet.</div>
      )}
    </section>
  )
}

function LeaderboardPanel({ leaderboard, auth, onViewAll }) {
    return (
      <section className="surface side-panel leaderboard-panel" id="leaderboard-panel">
        <div className="section-heading">
          <div><span className="section-label">FAN TABLE</span><h2>Leaderboard</h2></div>
          {onViewAll && (
            <button type="button" className="nav-button" onClick={onViewAll}>
              View All →
            </button>
          )}
        </div>
        {leaderboard.length ? (
          <div className="leaderboard">
            {leaderboard.slice(0, 3).map((fan) => (
              <div className={`leader-row ${auth?.user.id === fan.id ? 'leader-current' : ''}`} key={fan.id}>
                <span className="leader-rank">{fan.rank}</span>
                <span className="leader-avatar">{fan.name?.charAt(0)?.toUpperCase() || 'F'}</span>
                <b>{fan.name}{auth?.user.id === fan.id ? ' · You' : ''}</b>
                <strong>{fan.points}<small> pts</small></strong>
              </div>
            ))}
          </div>
        ) : <div className="empty-state">No leaderboard scores yet.</div>}
      </section>
    )
  }

  function ChatPanel({ auth, setView, chat, chatText, setChatText, sendChat, chatLoading, chatError, chatSuccess }) {
    return (
      <section className="surface side-panel chat-panel">
        <div className="section-heading">
          <div><span className="section-label">MATCHROOM</span><h2>Fan chat</h2></div>
          <span className="chat-count">{chat.length} messages</span>
        </div>
        <div className="chat-list" aria-live="polite">
          {chat.length ? [...chat].reverse().slice(0, 20).map((item) => (
            <article className="chat-message" key={item.id}>
              <span className="chat-avatar">{(item.user_name || 'F').charAt(0).toUpperCase()}</span>
              <div>
                <span><b>{item.user_name || 'Fan'}</b><small>{formatChatTime(item.created_at)}</small></span>
                <p>{item.message}</p>
              </div>
            </article>
          )) : <div className="empty-state">The conversation is quiet.</div>}
        </div>
        {auth ? (
          <form className="chat-form" onSubmit={sendChat}>
            <label className="sr-only" htmlFor="chat">Chat message</label>
            <input id="chat" maxLength="500" value={chatText} onChange={(event) => setChatText(event.target.value)} placeholder="Message the crowd" disabled={chatLoading} />
            <button className="send-button" type="submit" disabled={chatLoading} aria-label="Send chat message">
              {chatLoading ? '...' : 'Send'}
            </button>
          </form>
        ) : (
          <button className="lime-button" onClick={() => setView('login')}>Log in to chat</button>
        )}
        {chatError && <p className="form-feedback error" role="alert">{chatError}</p>}
        {chatSuccess && <p className="form-feedback success" role="status">{chatSuccess}</p>}
      </section>
    )
  }

  function AskPanel({ auth, setView, question, setQuestion, submitQuestion, askLoading, askError, answer }) {
    const examples = ['Who is the top scorer?', 'What is the total score?', 'How many wickets?']
    return (
      <section className="surface side-panel ask-panel">
        <div className="section-heading">
          <div><span className="section-label">MATCH AI</span><h2>Ask Match</h2></div>
          <span className="ai-orb" aria-hidden="true">AI</span>
        </div>
        {auth ? (
          <>
            <div className="example-questions">
              {examples.map((example) => (
                <button type="button" key={example} onClick={() => setQuestion(example)} disabled={askLoading}>{example}</button>
              ))}
            </div>
            <form className="ask-form" onSubmit={submitQuestion}>
              <label className="sr-only" htmlFor="question">Match question</label>
              <textarea id="question" maxLength="500" value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ask about the score, overs or players" disabled={askLoading} />
              <button className="lime-button" type="submit" disabled={askLoading || !question.trim()}>
                {askLoading ? 'Thinking...' : 'Ask Match'}
              </button>
            </form>
          </>
        ) : (
          <button className="lime-button" onClick={() => setView('login')}>Log in to ask</button>
        )}
        {askError && <div className="ask-response ask-error" role="alert">{askError}</div>}
        {answer && <div className="ask-response" role="status"><span>Answer</span><p>{answer}</p></div>}
      </section>
    )
  }

  function App() {
    const [auth, setAuth] = useState(() => {
      try {
        return JSON.parse(localStorage.getItem('krikbuzz-auth') || 'null')
      } catch {
        return null
      }
    })
    const [view, setView] = useState(auth ? 'match' : 'home')
    const [match, setMatch] = useState(null)
    const [innings, setInnings] = useState([])
    const [balls, setBalls] = useState([])
    const [fullHistory, setFullHistory] = useState([])
    const [chat, setChat] = useState([])
    const [leaderboard, setLeaderboard] = useState([])
    const [commentary, setCommentary] = useState([])
    const [commentaryUnavailable, setCommentaryUnavailable] = useState(false)
    const [error, setError] = useState('')
    const [authForm, setAuthForm] = useState({ name: '', email: '', password: '', role: 'fan' })
    const [chatText, setChatText] = useState('')
    const [chatLoading, setChatLoading] = useState(false)
    const [chatError, setChatError] = useState('')
    const [chatSuccess, setChatSuccess] = useState('')
    const [question, setQuestion] = useState('')
    const [answer, setAnswer] = useState('')
    const [askLoading, setAskLoading] = useState(false)
    const [askError, setAskError] = useState('')
    const [prediction, setPrediction] = useState({ bucket: '0-5' })
    const [myPredictions, setMyPredictions] = useState([])
    const [predictionLoading, setPredictionLoading] = useState(false)
    const [predictionError, setPredictionError] = useState('')
    const [wsStatus, setWsStatus] = useState('connecting')
    const [isOffline, setIsOffline] = useState(() => (typeof navigator !== 'undefined' ? !navigator.onLine : false))
    const [notifPermission, setNotifPermission] = useState(() => (typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'))
    const [summaries, setSummaries] = useState([])
    const socketRef = useRef(null)
    const activeCycleIdRef = useRef(null)
    const lastLiveSeqRef = useRef(0)

    const request = useCallback(async (path, options = {}) => {
      const response = await fetch(`${API}${path}`, {
        ...options,
        headers: { 'Content-Type': 'application/json', ...(auth?.token ? { Authorization: `Bearer ${auth.token}` } : {}), ...options.headers },
      })
      const data = await response.json().catch(() => ({ error: 'Unexpected server response' }))
      if (!response.ok) {
        const requestError = new Error(data.error || data.answer || 'Request failed')
        requestError.answer = data.answer
        throw requestError
      }
      return data
    }, [auth])

    const loadMatch = useCallback(async () => {
      try {
        const data = await request('/api/matches/demo')
        activeCycleIdRef.current = data.cycle?.id ? Number(data.cycle.id) : null
        setMatch(data.match)
        setInnings(data.innings)
        setBalls(data.recentBalls)
        const historyData = await request('/api/matches/demo/balls?since=0')
        setFullHistory(mergeDeliveryHistory([], historyData.balls || []))
        const [chatData, board, commentaryData, summaryData] = await Promise.all([
          request('/api/matches/demo/chat'),
          request('/api/matches/demo/leaderboard'),
          request('/api/matches/demo/commentary'),
          request('/api/matches/demo/summary').catch(() => ({ summaries: [] })),
        ])
        setChat(chatData.messages)
        setLeaderboard(board.leaderboard)
        setCommentary(commentaryData.commentary)
        setSummaries(summaryData.summaries || [])
        setCommentaryUnavailable(false)
        try {
          localStorage.setItem('krikbuzz-offline-scorecard', JSON.stringify({
            match: data.match,
            innings: data.innings,
            recentBalls: data.recentBalls,
            savedAt: Date.now(),
          }))
        } catch {}
        if (auth?.token) {
          try {
            setMyPredictions((await request('/api/matches/demo/predictions/me')).predictions)
          } catch {
            setMyPredictions([])
          }
        } else {
          setMyPredictions([])
        }
      } catch {
        try {
          const cached = JSON.parse(localStorage.getItem('krikbuzz-offline-scorecard') || 'null')
          if (cached?.match) {
            setMatch(cached.match)
            setInnings(cached.innings || [])
            setBalls(cached.recentBalls || [])
          }
        } catch {}
      }
    }, [auth, request])

    useEffect(() => {
      const handleOnline = () => {
        setIsOffline(false)
        if (view === 'match') loadMatch()
      }
      const handleOffline = () => setIsOffline(true)
      window.addEventListener('online', handleOnline)
      window.addEventListener('offline', handleOffline)
      return () => {
        window.removeEventListener('online', handleOnline)
        window.removeEventListener('offline', handleOffline)
      }
    }, [view, loadMatch])

    useEffect(() => {
      if (view === 'match') window.queueMicrotask(loadMatch)
    }, [view, loadMatch])

    useEffect(() => {
      if (view !== 'match') return
      let socket
      let timeout
      let lastSeq = 0
      const connect = () => {
        socket = new WebSocket(`${WS}/ws?matchId=demo&since=${lastSeq}`)
        socketRef.current = socket
        socket.onopen = () => setWsStatus('connected')
        socket.onmessage = (event) => {
          const message = JSON.parse(event.data)
          if (message.type === 'ball') {
            const seqNum = Number(message.seq)
            const isNewLiveBall = lastLiveSeqRef.current > 0 && seqNum > lastLiveSeqRef.current
            lastLiveSeqRef.current = Math.max(lastLiveSeqRef.current, seqNum)
            lastSeq = Math.max(lastSeq, seqNum)
            if (message.cycle_id !== undefined && activeCycleIdRef.current !== null
              && Number(message.cycle_id) !== activeCycleIdRef.current) return
            if (isNewLiveBall && message.wicket && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
              try {
                new Notification('Wicket! Krikbuzz Live', {
                  body: `${message.batter || 'Batter'} out (${message.over_number}.${message.ball_number})`,
                })
              } catch {}
            }
            setFullHistory((current) => mergeDeliveryHistory(current, [message]))
            setBalls((current) => {
              if (current.some((ball) => Number(ball.seq) === Number(message.seq))) return current
              return [...current, message].sort((a, b) => Number(a.seq) - Number(b.seq)).slice(-40)
            })
          }
          if (message.type === 'commentary') {
            setCommentary((current) => {
              if (current.some((item) => item.id === message.id)) return current
              return [{ id: message.id, seq: message.seq, text: message.text }, ...current].slice(0, 30)
            })
          }
          if (message.type === 'leaderboard') loadMatch(true)
          if (message.type === 'chat') {
            setChat((current) => {
              if (current.some((item) => item.id === message.id)) return current
              return [...current, { id: message.id, message: message.message, user_name: message.user_name || 'Fan', created_at: message.created_at }]
            })
          }
        }
        socket.onclose = () => {
          setWsStatus('reconnecting')
          timeout = window.setTimeout(connect, 1500)
        }
        socket.onerror = () => socket.close()
      }
      connect()
      // Vercel serverless functions cannot keep the local simulator interval
      // alive. Active match viewers request a tick; PostgreSQL serializes and
      // rate-limits generation globally. Poll persisted balls as WS instances
      // may differ between HTTP and WebSocket requests.
      let polling = false
      const advanceAndSync = async () => {
        if (polling || document.visibilityState === 'hidden') return
        polling = true
        try {
          await request('/api/matches/demo/tick', { method: 'POST' })
          const history = await request(`/api/matches/demo/balls?since=${lastSeq}`)
          for (const ball of history.balls || []) {
            const seqNum = Number(ball.seq)
            if (seqNum <= lastSeq) continue
            lastSeq = seqNum
            lastLiveSeqRef.current = Math.max(lastLiveSeqRef.current, seqNum)
            if (ball.cycle_id !== undefined && activeCycleIdRef.current !== null
              && Number(ball.cycle_id) !== activeCycleIdRef.current) continue
            setFullHistory((current) => mergeDeliveryHistory(current, [ball]))
            setBalls((current) => current.some((item) => Number(item.seq) === seqNum)
              ? current : [...current, ball].sort((a, b) => Number(a.seq) - Number(b.seq)).slice(-40))
          }
          if ((history.balls || []).length) loadMatch(true)
        } catch (error) {
          console.warn('Live score sync failed:', error.message)
        } finally {
          polling = false
        }
      }
      const tickTimer = window.setInterval(advanceAndSync, 3000)
      advanceAndSync()
      const keepAlive = window.setInterval(() => socket?.readyState === 1 && socket.send(JSON.stringify({ type: 'ping' })), 25000)
      return () => {
        window.clearTimeout(timeout)
        window.clearInterval(tickTimer)
        window.clearInterval(keepAlive)
        socket?.close()
      }
    }, [view, loadMatch, request])

    const submitAuth = async (mode) => {
      setError('')
      try {
        const data = await request(`/api/auth/${mode}`, { method: 'POST', body: JSON.stringify(authForm) })
        setAuth(data)
        localStorage.setItem('krikbuzz-auth', JSON.stringify(data))
        setView('match')
      } catch (err) {
        setError(err.message)
      }
    }

    const logout = () => {
      localStorage.removeItem('krikbuzz-auth')
      setAuth(null)
      setView('home')
    }

    const sendChat = async (event) => {
      event.preventDefault()
      const text = chatText.trim()
      if (!text) {
        setChatError('Enter a message.')
        return
      }
      setChatError('')
      setChatSuccess('')
      setChatLoading(true)
      try {
        await request('/api/matches/demo/chat', { method: 'POST', body: JSON.stringify({ text }) })
        setChatText('')
        setChatSuccess('Message delivered.')
        await loadMatch(true)
      } catch (err) {
        setChatError(err.message)
      } finally {
        setChatLoading(false)
      }
    }

    const submitQuestion = async (event) => {
      event.preventDefault()
      const trimmedQuestion = question.trim()
      if (!trimmedQuestion) {
        setAskError('Enter a match question.')
        return
      }
      setAnswer('')
      setAskError('')
      setAskLoading(true)
      try {
        const data = await request('/api/matches/demo/ask', {
          method: 'POST',
          body: JSON.stringify({ question: trimmedQuestion }),
        })
        setAnswer(data.answer)
      } catch (err) {
        setAskError(err.answer || err.message)
      } finally {
        setAskLoading(false)
      }
    }

    const submitPrediction = async (event) => {
      event.preventDefault()
      if (predictionLocked || existingPrediction) return
      setPredictionError('')
      setPredictionLoading(true)
      try {
        await request('/api/matches/demo/predictions', {
          method: 'POST',
          body: JSON.stringify({ innings: active?.innings_number || 1, over: currentOver, bucket: prediction.bucket }),
        })
        await loadMatch(true)
      } catch (err) {
        setPredictionError(err.message)
      } finally {
        setPredictionLoading(false)
      }
    }

    const active = innings.find((item) => item.status === 'live') || innings[0]
    const cycleStatus = match?.match_data?.result ? 'COMPLETED' : 'LIVE'
    const currentOver = active
      ? Math.floor((Number(active.legal_balls) || 0) / 6) + 1
      : 1
    const predictionLocked = active
      ? (Number(active.legal_balls) || 0) % 6 !== 0 || balls.some((ball) =>
          Number(ball.innings) === (active?.innings_number || 1) &&
          Number(ball.over_number) === currentOver
        )
      : false
    const existingPrediction = myPredictions.find(
      (item) => item.innings === (active?.innings_number || 1) && Number(item.over_number) === currentOver
    )
    const latestBall = balls.length ? balls[balls.length - 1] : null

    return (
      <div className="app-shell">
        <TopNav auth={auth} view={view} setView={setView} logout={logout} wsStatus={wsStatus} />
        {isOffline && (
          <div className="global-alert" role="status">
            Offline mode — showing cached scorecard (not live). Will refresh when connection returns.
          </div>
        )}
        {error && <div className="global-alert" role="alert">{error}</div>}

        {view === 'home' && (
          <main className="landing-page">
            <section className="landing-copy">
              <span className="landing-eyebrow">REAL-TIME CRICKET</span>
              <h1>Every ball.<br /><em>Every fan.</em></h1>
              <p>The live match centre for scores, predictions, conversation and AI-powered insight.</p>
              <button className="lime-button landing-button" onClick={() => setView(auth ? 'match' : 'login')}>Enter match centre</button>
            </section>
            <MatchHero match={match || { cycle: null, title: 'India vs Australia' }} active={active} balls={fullHistory} latestBall={latestBall} cycleStatus="LIVE" />
          </main>
        )}

        {(view === 'login' || view === 'signup') && (
          <main className="auth-page">
            <form className="auth-card" onSubmit={(event) => { event.preventDefault(); submitAuth(view === 'signup' ? 'signup' : 'login') }}>
              <span className="section-label">{view === 'signup' ? 'CREATE ACCOUNT' : 'WELCOME BACK'}</span>
              <h1>{view === 'signup' ? 'Join the crowd' : 'Log in'}</h1>
              {view === 'signup' && (
                <label>Display name<input value={authForm.name} onChange={(event) => setAuthForm({ ...authForm, name: event.target.value })} required /></label>
              )}
              <label>Email<input type="email" value={authForm.email} onChange={(event) => setAuthForm({ ...authForm, email: event.target.value })} required /></label>
              <label>Password<input type="password" minLength="8" value={authForm.password} onChange={(event) => setAuthForm({ ...authForm, password: event.target.value })} required /></label>
              {view === 'signup' && <p className="helper">New accounts are fan accounts. Admin access is controlled by the server.</p>}
              <button className="lime-button" type="submit">{view === 'signup' ? 'Create account' : 'Log in'}</button>
            </form>
          </main>
        )}

        {view === 'match' && (
          <main className="match-centre">
            {!match ? (
              <div className="empty-state">Match unavailable. <button onClick={() => loadMatch(false)}>Retry</button></div>
            ) : (
              <>
                <div className="band-overview">
                  <MatchHero match={match} active={active} balls={fullHistory} latestBall={latestBall} cycleStatus={cycleStatus} />
                  <InsightsPanel active={active} balls={fullHistory} cycleId={match.cycle?.id} />
                </div>

                {notifPermission === 'default' && (
                  <div style={{ marginTop: 12, display: 'flex', justifyContent: 'flex-end' }}>
                    <button
                      type="button"
                      className="nav-button"
                      onClick={async () => {
                        try {
                          const perm = await Notification.requestPermission()
                          setNotifPermission(perm)
                        } catch {}
                      }}
                    >
                      Enable wicket alerts
                    </button>
                  </div>
                )}

                <div className="dashboard-columns">
                  <div className="dashboard-col">
                    <BallTimeline balls={balls} />
                    <AskPanel auth={auth} setView={setView} question={question} setQuestion={setQuestion} submitQuestion={submitQuestion} askLoading={askLoading} askError={askError} answer={answer} />
                  </div>
                  <div className="dashboard-col">
                    <Scorecard active={active} balls={fullHistory} cycleId={match.cycle?.id} />
                    <section className="surface side-panel" aria-label="AI Innings Summary">
                      <div className="section-heading">
                        <div><span className="section-label">AI INNINGS SUMMARY</span><h2>Key Highlights</h2></div>
                      </div>
                      {summaries.length > 0 ? (
                        <ul style={{ margin: 0, paddingLeft: 18, display: 'grid', gap: 8, color: '#cfe0ee', fontSize: 13 }}>
                          {(summaries[summaries.length - 1]?.highlights || []).slice(0, 3).map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      ) : (
                        <div className="empty-state">Innings summary will appear when an innings completes.</div>
                      )}
                    </section>
                    <CommentaryPanel commentary={commentary} commentaryUnavailable={commentaryUnavailable} />
                  </div>
                  <div className="dashboard-col">
                    <PredictionPanel auth={auth} setView={setView} currentOver={currentOver} predictionLocked={predictionLocked} existingPrediction={existingPrediction} prediction={prediction} setPrediction={setPrediction} submitPrediction={submitPrediction} predictionLoading={predictionLoading} predictionError={predictionError} />
                    <ChatPanel auth={auth} setView={setView} chat={chat} chatText={chatText} setChatText={setChatText} sendChat={sendChat} chatLoading={chatLoading} chatError={chatError} chatSuccess={chatSuccess} />
                    <LeaderboardPanel leaderboard={leaderboard} auth={auth} onViewAll={() => setView('leaderboard')} />
                  </div>
                </div>
              </>
            )}
          </main>
        )}

        {view === 'leaderboard' && (
          <main className="match-centre">
            <LeaderboardPage leaderboard={leaderboard} auth={auth} />
          </main>
        )}

        {view === 'admin' && auth?.user?.role === 'admin' && (
          <main className="admin-page">
            <section className="surface admin-card">
              <span className="section-label">ADMIN CONTROL</span>
              <h1>Match simulator</h1>
              <p>Start or stop the demo simulator. Every toggle is enforced server-side.</p>
              <button className="lime-button" onClick={async () => {
                try {
                  await request('/api/matches/demo/simulate', { method: 'POST' })
                  await loadMatch(true)
                } catch (err) {
                  setError(err.message)
                }
              }}>Toggle live simulator</button>
            </section>
          </main>
        )}

        <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
          <button type="button" className={view === 'home' ? 'nav-active' : ''} onClick={() => setView('home')}>Home</button>
          <button type="button" className={view === 'match' ? 'nav-active' : ''} onClick={() => setView('match')}>Matches</button>
          <button type="button" onClick={() => { setView('match'); window.queueMicrotask(() => document.querySelector('[aria-label="Ask Match"]')?.scrollIntoView({ behavior: 'smooth' })) }}>Ask AI</button>
          <button type="button" onClick={() => { setView('match'); window.queueMicrotask(() => document.querySelector('.chat-panel')?.scrollIntoView({ behavior: 'smooth' })) }}>Chat</button>
          <button type="button" className={view === 'leaderboard' || view === 'login' ? 'nav-active' : ''} onClick={() => setView(auth ? 'leaderboard' : 'login')}>{auth ? 'Profile' : 'Log in'}</button>
        </nav>
      </div>
    )
  }

export default App
