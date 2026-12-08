import { useCallback, useEffect, useRef, useState } from 'react'
import {
  getBackendHealth,
  getCurrentSession,
  getCircularDependencies,
  getBrokenReferences,
  getDependencyImpact,
  getDependencyPath,
  getFormulaPatterns,
  getHardcodedValues,
  getInconsistentFormulas,
  getMissingFormulas,
  getWorkbookDependencies,
  getWorkbookDataQuality,
  getWorkbookDependencyGraph,
  getWorkbookFormulas,
  getWorkbooks,
  completeWorkbookAnalysis,
  deleteWorkbook,
  registerAccount,
  signIn,
  signOut,
  extractWorkbookDependencies,
  extractWorkbookFormulas,
  uploadWorkbook,
} from './services/api'
import {
  Activity,
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Bell,
  ChevronDown,
  CircleHelp,
  ClipboardCheck,
  Eye,
  FileSpreadsheet,
  Files,
  GitBranch,
  LayoutDashboard,
  LoaderCircle,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  Zap,
} from 'lucide-react'
import './App.css'

const navigation = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Workbooks', icon: Files },
  { label: 'Formula Analysis', icon: BarChart3 },
  { label: 'Dependencies', icon: GitBranch },
  { label: 'Anomaly Detection', icon: AlertTriangle },
  { label: 'Data Quality', icon: ClipboardCheck },
]

const dataQualityCategories = [
  {
    key: 'duplicate_records',
    title: 'Possible duplicate records',
    description: 'Repeated full rows after the first non-empty row.',
    emptyMessage: 'No repeated full rows were found.',
  },
  {
    key: 'duplicate_column_values',
    title: 'Repeated identifier values',
    description: 'Repeated values in columns selected for duplicate checks.',
    emptyMessage: 'No repeated values were found in selected columns.',
  },
  {
    key: 'missing_values',
    title: 'Missing values',
    description: 'Blank cells in rows that contain other data.',
    emptyMessage: 'No blank cells in populated rows were found.',
  },
  {
    key: 'missing_records',
    title: 'Entirely blank records',
    description: 'Completely blank rows between populated records.',
    emptyMessage: 'No blank rows between populated records were found.',
  },
  {
    key: 'high_missing_columns',
    title: 'Columns with high missingness',
    description: 'Columns meeting the selected blank-value threshold.',
    emptyMessage: 'No columns met the selected missing-value threshold.',
  },
  {
    key: 'invalid_dates',
    title: 'Possible invalid dates',
    description: 'Text values in date-dominant columns that are not ISO dates.',
    emptyMessage: 'No possible invalid dates were found.',
  },
  {
    key: 'inconsistent_types',
    title: 'Inconsistent data types',
    description: 'Values that differ from a clear dominant column type.',
    emptyMessage: 'No clear type inconsistencies were found.',
  },
  {
    key: 'numeric_outliers',
    title: 'Unusual numerical values',
    description: 'Values flagged by the selected method in columns with enough numeric data.',
    emptyMessage: 'No numerical outliers were flagged.',
  },
]

const helpTopics = [
  {
    category: 'Getting started',
    question: 'How do I upload a workbook?',
    answer: 'Sign in, then select an .xlsx Excel workbook up to 10 MB. Zelqora checks the file structure and lists its worksheets when the upload finishes.',
  },
  {
    category: 'Getting started',
    question: 'Where can I find my uploaded workbooks?',
    answer: 'Open Workbooks to browse your library, view worksheet details, and start an analysis. Use the search button in the top bar to find a workbook by name.',
  },
  {
    category: 'Understanding results',
    question: 'What does Formula Analysis show?',
    answer: 'It extracts formula locations and summarizes formula patterns across worksheet columns. It helps you compare structures and spot formulas that differ from their neighbors.',
  },
  {
    category: 'Understanding results',
    question: 'What are dependencies?',
    answer: 'Dependencies show which cells refer to other cells. Use the Dependencies page to explore relationships and trace how values can affect other formulas.',
  },
  {
    category: 'Understanding results',
    question: 'What does Anomaly Detection look for?',
    answer: 'It highlights potential issues such as hardcoded values, missing formulas, inconsistent formula patterns, and broken references. Review each finding in context before changing your workbook.',
  },
  {
    category: 'Understanding results',
    question: 'How does Data Quality flag possible issues?',
    answer: 'The Data Quality page looks for repeated full rows, blank records, blank cells, columns with high missingness, possible date and type inconsistencies, and numerical outliers. You can select identifier columns for repeated-value checks and choose an IQR, Z-score, or Modified Z-score method. Results are review prompts, not confirmed errors. The first non-empty row is treated as column headings.',
  },
  {
    category: 'Troubleshooting',
    question: 'Why was my workbook rejected?',
    answer: 'Uploads must be valid .xlsx files no larger than 10 MB. Try opening and resaving the workbook in Excel, then upload it again. Password-protected or damaged files may not be readable.',
  },
  {
    category: 'Troubleshooting',
    question: 'Why are analysis totals unavailable?',
    answer: 'Totals require a signed-in account and a successful connection to the analysis service. Check the service status below, then return to Overview and retry the analysis totals.',
  },
]

function getCompactDashboardPreference() {
  try {
    return window.localStorage.getItem('zelqora-compact-dashboard') === 'true'
  } catch (error) {
    console.error('Unable to read dashboard preference:', error)
    return false
  }
}

function App() {
  const [activePage, setActivePage] = useState('Overview')
  const [backendStatus, setBackendStatus] = useState('Checking...')
  const [workbookCount, setWorkbookCount] = useState('—')
  const [workbookNote, setWorkbookNote] = useState('Sign in to view your workbooks')
  const [user, setUser] = useState(null)
  const [authDialogOpen, setAuthDialogOpen] = useState(false)
  const [authMode, setAuthMode] = useState('login')
  const [authError, setAuthError] = useState('')
  const [authBusy, setAuthBusy] = useState(false)
  const [pendingWorkbook, setPendingWorkbook] = useState(null)
  const [uploadBusy, setUploadBusy] = useState(false)
  const [uploadMessage, setUploadMessage] = useState('')
  const [uploadError, setUploadError] = useState(false)
  const [workbooks, setWorkbooks] = useState([])
  const [workbooksLoading, setWorkbooksLoading] = useState(false)
  const [openPanel, setOpenPanel] = useState(null)
  const [searchTerm, setSearchTerm] = useState('')
  const [dialog, setDialog] = useState(null)
  const [selectedWorkbook, setSelectedWorkbook] = useState(null)
  const [analysisState, setAnalysisState] = useState(null)
  const [workbookToDelete, setWorkbookToDelete] = useState(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [deleteError, setDeleteError] = useState('')
  const [compactDashboard, setCompactDashboard] = useState(getCompactDashboardPreference)
  const [overviewRefreshKey, setOverviewRefreshKey] = useState(0)
  const [overviewStats, setOverviewStats] = useState({
    status: 'idle',
    dependencies: 0,
    anomalies: 0,
    completed: 0,
    total: 0,
    error: '',
  })
  const fileInputRef = useRef(null)

  const loadWorkbooks = useCallback(async () => {
    setWorkbooksLoading(true)
    try {
      const data = await getWorkbooks()
      const items = Array.isArray(data) ? data : data.results ?? []
      setWorkbooks(items)
      setWorkbookCount(items.length)
      setWorkbookNote('Uploaded workbooks')
    } catch (error) {
      console.error('Unable to load workbooks:', error)
      setWorkbooks([])
      setWorkbookCount('—')
      setWorkbookNote(
        error.status === 401 || error.status === 403
          ? 'Sign in to view your workbooks'
          : 'Unable to load workbooks'
      )
    } finally {
      setWorkbooksLoading(false)
    }
  }, [])

  async function handleWorkbookUpload(file) {
    setUploadBusy(true)
    setUploadMessage('')
    setUploadError(false)

    try {
      const result = await uploadWorkbook(file)
      setUploadMessage(result.message || `${file.name} uploaded successfully.`)
      await loadWorkbooks()
    } catch (error) {
      setUploadMessage(error.message || 'Unable to upload this workbook.')
      setUploadError(true)
    } finally {
      setUploadBusy(false)
    }
  }

  function handleWorkbookSelection(event) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''

    if (!file) return

    setUploadMessage('')
    setUploadError(false)

    if (!file.name.toLowerCase().endsWith('.xlsx')) {
      setUploadMessage('Only .xlsx Excel files are supported.')
      setUploadError(true)
      return
    }

    if (file.size > 10 * 1024 * 1024) {
      setUploadMessage('File size must not exceed 10 MB.')
      setUploadError(true)
      return
    }

    if (!user) {
      setPendingWorkbook(file)
      setAuthMode('login')
      setAuthError('Sign in to upload this workbook.')
      setAuthDialogOpen(true)
      return
    }

    handleWorkbookUpload(file)
  }

  useEffect(() => {
    let active = true

    async function checkBackend() {
      try {
        await getBackendHealth()
        if (!active) return
        setBackendStatus('Connected')
      } catch (error) {
        console.error('Backend health check failed:', error)
        if (active) setBackendStatus('Connection failed')
        return
      }

      try {
        const session = await getCurrentSession()
        if (!active) return

        if (session.authenticated) {
          setUser(session.user)
          await loadWorkbooks()
        }
      } catch (error) {
        console.error('Unable to check the signed-in account:', error)
        if (active) setWorkbookNote('Unable to check your account')
      }
    }

    checkBackend()
    return () => {
      active = false
    }
  }, [loadWorkbooks])

  useEffect(() => {
    if (activePage !== 'Overview') return undefined

    let active = true

    async function calculateOverviewStats() {
      await Promise.resolve()
      if (!active) return

      if (!user) {
        setOverviewStats({
          status: 'idle',
          dependencies: 0,
          anomalies: 0,
          completed: 0,
          total: 0,
          error: '',
        })
        return
      }

      if (workbooksLoading) {
        setOverviewStats({
          status: 'loading',
          dependencies: 0,
          anomalies: 0,
          completed: 0,
          total: workbooks.length,
          error: '',
        })
        return
      }

      if (workbookNote === 'Sign in to view your workbooks') return

      if (workbookNote === 'Unable to load workbooks') {
        setOverviewStats({
          status: 'error',
          dependencies: 0,
          anomalies: 0,
          completed: 0,
          total: 0,
          error: 'Unable to load workbooks, so analysis totals are unavailable.',
        })
        return
      }

      if (!workbooks.length) {
        setOverviewStats({
          status: 'ready',
          dependencies: 0,
          anomalies: 0,
          completed: 0,
          total: 0,
          error: '',
        })
        return
      }

      setOverviewStats({
        status: 'loading',
        dependencies: 0,
        anomalies: 0,
        completed: 0,
        total: workbooks.length,
        error: '',
      })

      let dependencyTotal = 0
      let anomalyTotal = 0

      try {
        for (let index = 0; index < workbooks.length; index += 1) {
          const workbook = workbooks[index]
          await extractWorkbookFormulas(workbook.id)

          await extractWorkbookDependencies(workbook.id)
          const [
            dependencies,
            hardcodedValues,
            missingFormulas,
            inconsistentFormulas,
            brokenReferences,
          ] = await Promise.all([
            getWorkbookDependencies(workbook.id),
            getHardcodedValues(workbook.id),
            getMissingFormulas(workbook.id),
            getInconsistentFormulas(workbook.id),
            getBrokenReferences(workbook.id),
          ])

          const workbookAnomalyCounts = [
            hardcodedValues.hardcoded_value_count,
            missingFormulas.missing_formula_count,
            inconsistentFormulas.inconsistent_formula_count,
            brokenReferences.broken_reference_count,
          ]
          if (
            !Number.isInteger(dependencies.dependency_count) ||
            dependencies.dependency_count < 0 ||
            workbookAnomalyCounts.some(
              (count) => !Number.isInteger(count) || count < 0
            )
          ) {
            throw new Error(`The analysis API returned invalid totals for "${workbook.name}".`)
          }

          dependencyTotal += dependencies.dependency_count
          anomalyTotal += workbookAnomalyCounts.reduce((total, count) => total + count, 0)

          if (active) {
            setOverviewStats({
              status: 'loading',
              dependencies: dependencyTotal,
              anomalies: anomalyTotal,
              completed: index + 1,
              total: workbooks.length,
              error: '',
            })
          }
        }

        if (active) {
          setOverviewStats({
            status: 'ready',
            dependencies: dependencyTotal,
            anomalies: anomalyTotal,
            completed: workbooks.length,
            total: workbooks.length,
            error: '',
          })
        }
      } catch (error) {
        console.error('Unable to calculate overview analysis totals:', error)
        if (active) {
          setOverviewStats({
            status: 'error',
            dependencies: 0,
            anomalies: 0,
            completed: 0,
            total: workbooks.length,
            error: error.message || 'Unable to calculate analysis totals.',
          })
        }
      }
    }

    calculateOverviewStats()
    return () => {
      active = false
    }
  }, [
    activePage,
    user,
    workbooks,
    workbooksLoading,
    workbookNote,
    overviewRefreshKey,
  ])

  async function handleAuthSubmit(event) {
    event.preventDefault()
    setAuthError('')

    const formData = new FormData(event.currentTarget)
    const username = formData.get('username').trim()
    const password = formData.get('password')

    if (
      authMode === 'register' &&
      password !== formData.get('confirmPassword')
    ) {
      setAuthError('Passwords do not match.')
      return
    }

    setAuthBusy(true)
    try {
      const session = authMode === 'register'
        ? await registerAccount({ username, password })
        : await signIn({ username, password })
      setUser(session.user)
      setAuthDialogOpen(false)
      if (pendingWorkbook) {
        const file = pendingWorkbook
        setPendingWorkbook(null)
        await handleWorkbookUpload(file)
      } else {
        await loadWorkbooks()
      }
    } catch (error) {
      setAuthError(error.message)
    } finally {
      setAuthBusy(false)
    }
  }

  async function handleSignOut() {
    try {
      await signOut()
      setUser(null)
      setWorkbooks([])
      setSelectedWorkbook(null)
      setWorkbookCount('—')
      setWorkbookNote('Sign in to view your workbooks')
      setOverviewStats({
        status: 'idle',
        dependencies: 0,
        anomalies: 0,
        completed: 0,
        total: 0,
        error: '',
      })
      setActivePage('Overview')
    } catch (error) {
      console.error('Unable to sign out:', error)
      setAuthError(error.message)
      setAuthDialogOpen(true)
    }
  }

  async function handleAnalyzeWorkbook(workbook) {
    setDialog({ type: 'analysis', workbook })
    setAnalysisState({
      workbookId: workbook.id,
      loading: true,
      error: '',
      result: null,
    })

    try {
      const [formulaExtraction, dependencyExtraction] = await Promise.all([
        extractWorkbookFormulas(workbook.id),
        extractWorkbookDependencies(workbook.id),
      ])
      const [
        formulaPatterns,
        hardcodedValues,
        missingFormulas,
        inconsistentFormulas,
        brokenReferences,
      ] = await Promise.all([
        getFormulaPatterns(workbook.id),
        getHardcodedValues(workbook.id),
        getMissingFormulas(workbook.id),
        getInconsistentFormulas(workbook.id),
        getBrokenReferences(workbook.id),
      ])

      const completedWorkbook = await completeWorkbookAnalysis(workbook.id)
      setWorkbooks((items) =>
        items.map((item) =>
          item.id === completedWorkbook.id ? completedWorkbook : item
        )
      )
      setAnalysisState({
        workbookId: workbook.id,
        loading: false,
        error: '',
        result: {
          formulaCount: formulaPatterns.formula_count ?? formulaExtraction.formulas_extracted,
          dependencyCount: dependencyExtraction.dependencies_extracted,
          hardcodedCount: hardcodedValues.hardcoded_value_count,
          missingCount: missingFormulas.missing_formula_count,
          inconsistentCount: inconsistentFormulas.inconsistent_formula_count,
          inconsistentFindings: inconsistentFormulas.findings ?? [],
          brokenReferenceCount: brokenReferences.broken_reference_count,
        },
      })
    } catch (error) {
      console.error(`Unable to analyze workbook "${workbook.name}":`, error)
      setAnalysisState({
        workbookId: workbook.id,
        loading: false,
        error: error.message || 'Unable to analyze this workbook.',
        result: null,
      })
    }
  }

  async function confirmWorkbookDeletion() {
    if (!workbookToDelete || deleteBusy) return

    setDeleteBusy(true)
    setDeleteError('')
    try {
      await deleteWorkbook(workbookToDelete.id)
      setWorkbooks((items) =>
        items.filter((item) => item.id !== workbookToDelete.id)
      )
      setWorkbookCount((count) =>
        typeof count === 'number' ? Math.max(0, count - 1) : count
      )
      setWorkbookToDelete(null)
    } catch (error) {
      console.error(`Unable to delete workbook "${workbookToDelete.name}":`, error)
      setDeleteError(error.message || 'Unable to delete this workbook.')
    } finally {
      setDeleteBusy(false)
    }
  }

  function openWorkbookDetails(workbook) {
    setSelectedWorkbook(workbook)
    setActivePage('Workbook Details')
    setOpenPanel(null)
    setDialog(null)
  }

  const matchingWorkbooks = workbooks.filter((workbook) =>
    workbook.name?.toLowerCase().includes(searchTerm.trim().toLowerCase())
  )
  const recentActivities = workbooks.flatMap((workbook) => {
    const activities = [{
      id: `${workbook.id}-upload`,
      type: 'upload',
      title: 'Workbook uploaded',
      name: workbook.name,
      timestamp: workbook.uploaded_at,
    }]

    if (workbook.status === 'completed') {
      activities.push({
        id: `${workbook.id}-analysis`,
        type: 'analysis',
        title: 'Analysis completed',
        name: workbook.name,
        timestamp: workbook.updated_at,
      })
    }

    return activities
  }).sort((first, second) =>
    new Date(second.timestamp).getTime() - new Date(first.timestamp).getTime()
  ).slice(0, 5)
  const completedAnalysisCount = workbooks.filter(
    (workbook) => workbook.status === 'completed'
  ).length
  const overviewTotalsNote = overviewStats.status === 'loading'
    ? overviewStats.total
      ? `Analyzing workbook ${Math.min(overviewStats.completed + 1, overviewStats.total)} of ${overviewStats.total}`
      : 'Loading workbooks...'
    : overviewStats.status === 'error'
      ? 'Analysis totals unavailable'
      : overviewStats.status === 'ready'
        ? overviewStats.total
          ? `Across ${overviewStats.total} workbooks`
          : 'No workbooks to analyze'
        : user
          ? 'Waiting for workbooks'
          : 'Sign in to analyze workbooks'
  const getOverviewMetric = (metric) =>
    overviewStats.status === 'ready' ? overviewStats[metric] : '—'
  const analysisCoverageNote = !user
    ? 'Sign in to view completed analyses'
    : workbooksLoading
      ? 'Refreshing analysis status...'
      : workbookNote === 'Unable to load workbooks'
        ? 'Analysis status unavailable'
        : workbooks.length
          ? `Across ${workbooks.length} workbooks`
          : 'Upload a workbook to get started'

  return (
    <div className={`app-shell ${compactDashboard ? 'compact-dashboard' : ''}`}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon"><Activity size={23} /></div>
          <div>
            <h2>ZELQORA</h2>
            <span>SPREADSHEET INTELLIGENCE</span>
          </div>
        </div>

        <div className="workspace-label">WORKSPACE</div>

        <nav className="navigation">
          {navigation.map(({ label, icon: Icon }) => (
            <button
              key={label}
              className={`nav-item ${activePage === label || (activePage === 'Workbook Details' && label === 'Workbooks') ? 'active' : ''}`}
              onClick={() => setActivePage(label)}
            >
              <Icon size={19} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <button
            className={`nav-item ${activePage === 'Settings' ? 'active' : ''}`}
            onClick={() => setActivePage('Settings')}
          >
            <Settings size={19} />
            <span>Settings</span>
          </button>
          <button
            className={`nav-item ${activePage === 'Help & Support' ? 'active' : ''}`}
            onClick={() => setActivePage('Help & Support')}
          >
            <CircleHelp size={19} />
            <span>Help & Support</span>
          </button>

          <div className="profile">
            <div className="avatar">
              {user ? user.username.charAt(0).toUpperCase() : 'G'}
            </div>
            <div className="profile-info">
              <strong>{user?.username || 'Guest'}</strong>
              <span>{user ? 'Workspace Owner' : 'Not signed in'}</span>
            </div>
            <ChevronDown size={16} />
          </div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="breadcrumb">
            Workspace <span>/</span>
            {activePage === 'Workbook Details' ? (
              <>
                <button
                  className="breadcrumb-link"
                  type="button"
                  onClick={() => setActivePage('Workbooks')}
                >
                  Workbooks
                </button>
                <span>/</span>
                <strong>{selectedWorkbook?.name || 'Workbook details'}</strong>
              </>
            ) : <strong>{activePage}</strong>}
          </div>
          <div className="topbar-actions">
            <div className={`status ${backendStatus === 'Connected' ? 'online' : backendStatus === 'Checking...' ? 'checking' : 'offline'}`}>
            <span />
              {backendStatus === 'Connected' ? 'Backend connected' : backendStatus}
            </div>
            <div className="topbar-tool">
              <button
                className="icon-button"
                aria-label="Search workbooks"
                aria-expanded={openPanel === 'search'}
                aria-controls="workbook-search-panel"
                onClick={() => setOpenPanel(openPanel === 'search' ? null : 'search')}
              >
                <Search size={19} />
              </button>
              {openPanel === 'search' && (
                <div className="topbar-popover search-popover" id="workbook-search-panel">
                  <label htmlFor="workbook-search">Search workbooks</label>
                  <input
                    id="workbook-search"
                    type="search"
                    placeholder="Enter a workbook name"
                    value={searchTerm}
                    onChange={(event) => setSearchTerm(event.target.value)}
                    autoFocus
                  />
                  <div className="popover-results">
                    {!user ? (
                      <p>
                        Sign in to search your workbooks.{' '}
                        <button
                          className="text-button"
                          type="button"
                          onClick={() => {
                            setOpenPanel(null)
                            setAuthMode('login')
                            setAuthError('')
                            setAuthDialogOpen(true)
                          }}
                        >
                          Sign in
                        </button>
                      </p>
                    ) : workbookNote === 'Unable to load workbooks' ? (
                      <p>Unable to load your workbooks. Please try again later.</p>
                    ) : matchingWorkbooks.length ? (
                      matchingWorkbooks.slice(0, 6).map((workbook) => (
                        <button
                          className="popover-result"
                          key={workbook.id}
                          type="button"
                          onClick={() => openWorkbookDetails(workbook)}
                        >
                          <FileSpreadsheet size={16} />
                          <span>{workbook.name}</span>
                        </button>
                      ))
                    ) : (
                      <p>{searchTerm ? 'No matching workbooks.' : 'No workbooks to search yet.'}</p>
                    )}
                  </div>
                </div>
              )}
            </div>
            <div className="topbar-tool">
              <button
                className="icon-button"
                aria-label="Notifications"
                aria-expanded={openPanel === 'notifications'}
                aria-controls="notifications-panel"
                onClick={() => setOpenPanel(openPanel === 'notifications' ? null : 'notifications')}
              >
                <Bell size={19} />
              </button>
              {openPanel === 'notifications' && (
                <div className="topbar-popover notifications-popover" id="notifications-panel">
                  <strong className="popover-title">Recent updates</strong>
                  <div className="notification-status">
                    <span className={`notification-dot ${backendStatus === 'Connected' ? '' : 'offline'}`} />
                    <span>Backend: {backendStatus}</span>
                  </div>
                  {!user ? (
                    <p className="popover-empty">Sign in to view recent updates.</p>
                  ) : workbookNote === 'Unable to load workbooks' ? (
                    <p className="popover-empty">Unable to load recent updates.</p>
                  ) : workbooks.length ? (
                    <div className="notification-list">
                      {workbooks.slice(0, 4).map((workbook) => (
                        <button
                          className="notification-item"
                          key={workbook.id}
                          type="button"
                          onClick={() => openWorkbookDetails(workbook)}
                        >
                          <FileSpreadsheet size={16} />
                          <span>
                            <strong>Workbook uploaded</strong>
                            <span>{workbook.name}</span>
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="popover-empty">No workbook updates yet.</p>
                  )}
                </div>
              )}
            </div>
            {user ? (
              <button className="account-button" onClick={handleSignOut}>
                <span className="avatar small">
                  {user.username.charAt(0).toUpperCase()}
                </span>
                Sign out
              </button>
            ) : (
              <button
                className="account-button"
                onClick={() => {
                  setAuthMode('login')
                  setAuthError('')
                  setAuthDialogOpen(true)
                }}
                disabled={backendStatus !== 'Connected'}
              >
                Sign in
              </button>
            )}
          </div>
        </header>

        <section className="page-content">
          <div className="welcome-row">
            <input
              ref={fileInputRef}
              className="file-input"
              type="file"
              accept=".xlsx"
              aria-label="Choose an Excel workbook to upload"
              onChange={handleWorkbookSelection}
            />
            <div>
              <p className={`eyebrow ${activePage === 'Dependencies' ? 'dependency-eyebrow' : ''}`}>
                {activePage === 'Settings'
                  ? 'WORKSPACE PREFERENCES'
                  : activePage === 'Help & Support'
                    ? 'GUIDES AND TROUBLESHOOTING'
                  : activePage === 'Dependencies'
                  ? 'WORKBOOK RELATIONSHIP INTELLIGENCE'
                  : activePage === 'Data Quality'
                    ? 'DATA QUALITY INTELLIGENCE'
                  : activePage === 'Anomaly Detection'
                    ? 'SPREADSHEET QUALITY INTELLIGENCE'
                    : activePage === 'Formula Analysis'
                      ? 'FORMULA INTELLIGENCE'
                    : 'SPREADSHEET INTELLIGENCE PLATFORM'}
              </p>
              <h1>
                {activePage === 'Overview'
                  ? 'Your workspace, at a glance.'
                  : activePage === 'Workbooks'
                    ? 'Workbook library'
                    : activePage === 'Workbook Details'
                      ? selectedWorkbook?.name || 'Workbook details'
                    : activePage === 'Dependencies'
                      ? 'Dependency Analysis'
                    : activePage === 'Data Quality'
                      ? 'Data Quality Intelligence'
                    : activePage === 'Anomaly Detection'
                      ? 'Anomaly Detection Dashboard'
                    : activePage === 'Formula Analysis'
                      ? 'Formula Intelligence'
                    : activePage}
              </h1>
              <p className="subtitle">
                {activePage === 'Workbooks'
                  ? 'Browse your uploaded spreadsheets and explore their analysis.'
                  : activePage === 'Workbook Details'
                    ? 'Review workbook information and worksheet contents before analysis.'
                  : activePage === 'Dependencies'
                    ? 'Explore cell relationships, trace dependency paths, and understand workbook impact.'
                  : activePage === 'Data Quality'
                    ? 'Review duplicate records and identifiers, missing data, type inconsistencies, invalid dates, and unusual numbers.'
                  : activePage === 'Anomaly Detection'
                    ? 'Identify unusual values, formula gaps, inconsistent patterns, and broken references.'
                  : activePage === 'Formula Analysis'
                    ? 'Explore formula records, compare structures, and understand formula distribution across worksheets.'
                  : activePage === 'Settings'
                  ? 'Manage your workspace preferences and account.'
                  : activePage === 'Help & Support'
                  ? 'Find guidance for uploading workbooks, understanding results, and solving common issues.'
                  : 'Discover hidden patterns, trace formula relationships, and uncover spreadsheet anomalies.'}
              </p>
            </div>
            {activePage === 'Workbook Details' && selectedWorkbook ? (
              <div className="detail-page-actions">
                <button
                  className="secondary-button"
                  type="button"
                  onClick={() => setActivePage('Workbooks')}
                >
                  Back to workbooks
                </button>
                <button
                  className="primary-button"
                  type="button"
                  onClick={() => handleAnalyzeWorkbook(selectedWorkbook)}
                >
                  <Zap size={16} /> Analyze workbook
                </button>
              </div>
            ) : !['Settings', 'Help & Support'].includes(activePage) && (
            <div className="upload-actions">
              <button
                className="primary-button"
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadBusy}
              >
                <Upload size={18} />
                {uploadBusy ? 'Uploading...' : 'Upload workbook'}
              </button>
              {uploadMessage && (
                <p
                  className={`upload-feedback ${uploadError ? 'error' : ''}`}
                  role={uploadError ? 'alert' : 'status'}
                >
                  {uploadMessage}
                </p>
              )}
            </div>
            )}
          </div>

          {activePage === 'Workbook Details' && selectedWorkbook ? (
            <WorkbookDetails
              workbook={selectedWorkbook}
            />
          ) : activePage === 'Workbooks' ? (
            <WorkbookLibrary
              user={user}
              workbooks={workbooks}
              loading={workbooksLoading}
              note={workbookNote}
              onRetry={loadWorkbooks}
              analyzingWorkbookId={
                analysisState?.loading ? analysisState.workbookId : null
              }
              onSignIn={() => {
                setAuthMode('login')
                setAuthError('')
                setAuthDialogOpen(true)
              }}
              onView={openWorkbookDetails}
              onAnalyze={handleAnalyzeWorkbook}
              onDelete={(workbook) => {
                setDeleteError('')
                setWorkbookToDelete(workbook)
              }}
            />
          ) : activePage === 'Dependencies' ? (
            <DependencyDashboard
              user={user}
              workbooks={workbooks}
              workbooksLoading={workbooksLoading}
              workbookNote={workbookNote}
              onRetry={loadWorkbooks}
              onSignIn={() => {
                setAuthMode('login')
                setAuthError('')
                setAuthDialogOpen(true)
              }}
            />
          ) : activePage === 'Anomaly Detection' ? (
            <AnomalyDashboard
              user={user}
              workbooks={workbooks}
              workbooksLoading={workbooksLoading}
              workbookNote={workbookNote}
              onRetry={loadWorkbooks}
              onSignIn={() => {
                setAuthMode('login')
                setAuthError('')
                setAuthDialogOpen(true)
              }}
            />
          ) : activePage === 'Data Quality' ? (
            <DataQualityDashboard
              user={user}
              workbooks={workbooks}
              workbooksLoading={workbooksLoading}
              workbookNote={workbookNote}
              onRetry={loadWorkbooks}
              onSignIn={() => {
                setAuthMode('login')
                setAuthError('')
                setAuthDialogOpen(true)
              }}
            />
          ) : activePage === 'Formula Analysis' ? (
            <FormulaDashboard
              user={user}
              workbooks={workbooks}
              workbooksLoading={workbooksLoading}
              workbookNote={workbookNote}
              onRetry={loadWorkbooks}
              onSignIn={() => {
                setAuthMode('login')
                setAuthError('')
                setAuthDialogOpen(true)
              }}
            />
          ) : activePage === 'Settings' ? (
            <SettingsPage
              user={user}
              compactDashboard={compactDashboard}
              onCompactDashboardChange={(enabled) => {
                setCompactDashboard(enabled)
                try {
                  window.localStorage.setItem('zelqora-compact-dashboard', String(enabled))
                } catch (error) {
                  console.error('Unable to save dashboard preference:', error)
                }
              }}
              onSignIn={() => {
                setAuthMode('login')
                setAuthError('')
                setAuthDialogOpen(true)
              }}
              onSignOut={handleSignOut}
            />
          ) : activePage === 'Help & Support' ? (
            <HelpSupportPage
              user={user}
              backendStatus={backendStatus}
              onUpload={() => fileInputRef.current?.click()}
              onSignIn={() => {
                setAuthMode('login')
                setAuthError('')
                setAuthDialogOpen(true)
              }}
              onNavigate={setActivePage}
            />
          ) : (
            <>
              <div className="hero-card">
                <div className="hero-copy">
                  <div className="hero-tag"><Zap size={14} /> INTELLIGENCE BEYOND CELLS</div>
                  <h2>Beyond the numbers.<br />Discover the hidden connections.</h2>
                  <p>
                    Zelqora examines your spreadsheets to reveal formula patterns,
                    dependencies, and unusual structures that deserve attention.
                  </p>
                  <button className="hero-button" onClick={() => setActivePage('Workbooks')}>
                    Explore workbooks <ArrowUpRight size={17} />
                  </button>
                </div>
                <div className="hero-graphic">
                  <div className="graphic-orbit orbit-one" />
                  <div className="graphic-orbit orbit-two" />
                  <div className="graphic-center"><FileSpreadsheet size={39} /></div>
                  <div className="graphic-node node-one"><GitBranch size={20} /></div>
                  <div className="graphic-node node-two"><BarChart3 size={20} /></div>
                  <div className="graphic-node node-three"><ShieldCheck size={20} /></div>
                </div>
              </div>

              <div className="section-heading">
                <div>
                  <h2>Workspace overview</h2>
                  <p>Your spreadsheet intelligence at a glance</p>
                </div>
                <span className="period-label">ALL TIME <ChevronDown size={15} /></span>
              </div>

              {overviewStats.status === 'error' && (
                <div className="overview-analysis-error" role="alert">
                  <span>{overviewStats.error}</span>
                  <button
                    className="secondary-button"
                    type="button"
                    onClick={() => {
                      if (workbookNote === 'Unable to load workbooks') {
                        loadWorkbooks()
                      } else {
                        setOverviewRefreshKey((key) => key + 1)
                      }
                    }}
                  >
                    {workbookNote === 'Unable to load workbooks' ? 'Retry workbooks' : 'Retry analysis'}
                  </button>
                </div>
              )}

              <div className="stats-grid">
                <StatCard icon={Files} label="Total workbooks" value={workbookCount} note={workbookNote} />
                <StatCard
                  icon={GitBranch}
                  label="Formula dependencies"
                  value={getOverviewMetric('dependencies')}
                  note={overviewTotalsNote}
                />
                <StatCard
                  icon={AlertTriangle}
                  label="Anomalies detected"
                  value={getOverviewMetric('anomalies')}
                  note={overviewTotalsNote}
                />
                <StatCard
                  icon={ShieldCheck}
                  label="Completed analyses"
                  value={user && !workbooksLoading && workbookNote !== 'Unable to load workbooks'
                    ? completedAnalysisCount
                    : '—'}
                  note={analysisCoverageNote}
                />
              </div>

              <div className="bottom-grid">
                <div className="panel activity-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Recent activity</h2>
                      <p>Your latest workspace operations</p>
                    </div>
                    <Activity size={19} />
                  </div>
                  {!user ? (
                    <div className="empty-state">
                      <div className="empty-icon"><Files size={24} /></div>
                      <strong>Sign in to view recent activity</strong>
                      <span>Your workbook uploads and analyses are private to your account.</span>
                      <button
                        className="primary-button"
                        type="button"
                        onClick={() => {
                          setAuthMode('login')
                          setAuthError('')
                          setAuthDialogOpen(true)
                        }}
                        disabled={backendStatus !== 'Connected'}
                      >
                        Sign in
                      </button>
                    </div>
                  ) : workbooksLoading ? (
                    <div className="empty-state" role="status">
                      <LoaderCircle className="activity-loading-icon" size={24} />
                      <strong>Loading recent activity</strong>
                    </div>
                  ) : workbookNote === 'Unable to load workbooks' ? (
                    <div className="empty-state">
                      <div className="empty-icon"><Files size={24} /></div>
                      <strong>Activity couldn't be loaded</strong>
                      <span>Try reloading your workbooks to see recent activity.</span>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={loadWorkbooks}
                      >
                        Retry
                      </button>
                    </div>
                  ) : recentActivities.length ? (
                    <div className="activity-list">
                      {recentActivities.map((item) => {
                        const Icon = item.type === 'analysis' ? BarChart3 : FileSpreadsheet
                        return (
                          <div className="activity-item" key={item.id}>
                            <span className={`activity-item-icon ${item.type}`}>
                              <Icon size={16} />
                            </span>
                            <div className="activity-item-copy">
                              <strong>{item.title}</strong>
                              <span title={item.name}>{item.name}</span>
                            </div>
                            <time dateTime={item.timestamp}>{formatUploadDate(item.timestamp)}</time>
                          </div>
                        )
                      })}
                    </div>
                  ) : (
                    <div className="empty-state">
                      <div className="empty-icon"><Files size={24} /></div>
                      <strong>No activity yet</strong>
                      <span>Upload a workbook to see it appear here.</span>
                      <button
                        className="primary-button"
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={uploadBusy}
                      >
                        <Upload size={16} />
                        {uploadBusy ? 'Uploading...' : 'Upload workbook'}
                      </button>
                    </div>
                  )}
                </div>

                <div className="panel insight-panel">
                  <div className="panel-heading">
                    <div>
                      <h2>Analysis capabilities</h2>
                      <p>What Zelqora can investigate</p>
                    </div>
                    <Zap size={19} />
                  </div>
                  <div className="capability-list">
                    <Capability icon={BarChart3} title="Formula patterns" description="Compare formula structures." />
                    <Capability icon={GitBranch} title="Cell dependencies" description="Trace relationships between cells." />
                    <Capability icon={AlertTriangle} title="Anomaly detection" description="Highlight unusual spreadsheet patterns." />
                    <Capability icon={ClipboardCheck} title="Data quality" description="Review blanks, duplicates, types, dates, and outliers." />
                  </div>
                </div>
              </div>
            </>
          )}
          <footer aria-label="Site footer">
            <span>© {new Date().getFullYear()} ZELQORA</span>
            <span>Beyond the numbers. Discover the hidden connections.</span>
            <nav className="footer-links" aria-label="Footer navigation">
              <button type="button" onClick={() => setActivePage('Workbooks')}>
                Workbooks
              </button>
              <button type="button" onClick={() => setActivePage('Help & Support')}>
                Help &amp; Support
              </button>
            </nav>
          </footer>
        </section>

        {dialog?.type === 'analysis' && (
          <Modal
            title={`Analysis: ${dialog.workbook.name}`}
            onClose={() => setDialog(null)}
          >
            {analysisState?.workbookId !== dialog.workbook.id || analysisState.loading ? (
              <div className="analysis-progress" role="status">
                <LoaderCircle size={23} />
                <span>Extracting formulas and analyzing workbook...</span>
              </div>
            ) : analysisState.error ? (
              <p className="analysis-error" role="alert">{analysisState.error}</p>
            ) : (
              <>
                <p className="modal-description">
                  Analysis results for {dialog.workbook.name}.
                </p>
                <div className="analysis-results">
                  <AnalysisMetric label="Formulas" value={analysisState.result.formulaCount} />
                  <AnalysisMetric label="Dependencies" value={analysisState.result.dependencyCount} />
                  <AnalysisMetric label="Hardcoded values" value={analysisState.result.hardcodedCount} />
                  <AnalysisMetric label="Missing formulas" value={analysisState.result.missingCount} />
                  <AnalysisMetric label="Inconsistent formulas" value={analysisState.result.inconsistentCount} />
                  <AnalysisMetric label="Broken references" value={analysisState.result.brokenReferenceCount} />
                </div>
                <section className="inconsistent-findings">
                  <div className="finding-section-heading">
                    <h3>Inconsistent formula details</h3>
                    <p>
                      Expected patterns are the most common formula pattern in the same worksheet column.
                    </p>
                  </div>
                  {analysisState.result.inconsistentFindings.length ? (
                    <div className="finding-list">
                      {analysisState.result.inconsistentFindings.map((finding) => (
                        <article
                          className="finding-card"
                          key={`${finding.worksheet}-${finding.cell}`}
                        >
                          <div className="finding-cell">
                            <strong>{finding.worksheet}!{finding.cell}</strong>
                            <span>Review</span>
                          </div>
                          <div className="finding-field">
                            <span>Formula</span>
                            <code>{finding.formula || 'Formula unavailable'}</code>
                          </div>
                          <div className="finding-patterns">
                            <div className="finding-field">
                              <span>Expected pattern</span>
                              <code>{finding.expected_pattern || 'Not available'}</code>
                            </div>
                            <div className="finding-field">
                              <span>Detected pattern</span>
                              <code>{finding.detected_pattern || 'Not available'}</code>
                            </div>
                          </div>
                          <div className="finding-field">
                            <span>Why it was flagged</span>
                            <p>{finding.reason || 'This formula differs from the expected pattern.'}</p>
                          </div>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <p className="no-findings">No inconsistent formulas were flagged.</p>
                  )}
                </section>
                <p className="settings-note">Analysis completed successfully.</p>
              </>
            )}
          </Modal>
        )}

        {workbookToDelete && (
          <Modal
            title="Delete workbook?"
            onClose={() => {
              if (!deleteBusy) {
                setWorkbookToDelete(null)
                setDeleteError('')
              }
            }}
          >
            <p className="modal-description">
              This permanently deletes <strong>{workbookToDelete.name}</strong>, its uploaded file,
              worksheets, and saved analysis data. This action cannot be undone.
            </p>
            {deleteError && <p className="analysis-error" role="alert">{deleteError}</p>}
            <div className="delete-confirm-actions">
              <button
                className="secondary-button"
                type="button"
                onClick={() => {
                  setWorkbookToDelete(null)
                  setDeleteError('')
                }}
                disabled={deleteBusy}
              >
                Cancel
              </button>
              <button
                className="danger-button"
                type="button"
                onClick={confirmWorkbookDeletion}
                disabled={deleteBusy}
              >
                {deleteBusy ? <LoaderCircle size={16} /> : <Trash2 size={16} />}
                {deleteBusy ? 'Deleting...' : 'Delete workbook'}
              </button>
            </div>
          </Modal>
        )}

        {authDialogOpen && (
          <div className="auth-backdrop">
            <section
              className="auth-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="auth-title"
            >
              <button
                className="auth-close"
                type="button"
                aria-label="Close sign-in dialog"
                onClick={() => {
                  setAuthDialogOpen(false)
                  setPendingWorkbook(null)
                }}
              >
                ×
              </button>
              <p className="eyebrow">ZELQORA WORKSPACE</p>
              <h2 id="auth-title">
                {authMode === 'login' ? 'Sign in' : 'Create your account'}
              </h2>
              <p className="auth-description">
                Your workbook count is private to your account.
              </p>
              <form className="auth-form" onSubmit={handleAuthSubmit}>
                <label>
                  Username
                  <input
                    name="username"
                    type="text"
                    autoComplete="username"
                    maxLength={150}
                    required
                  />
                </label>
                <label>
                  Password
                  <input
                    name="password"
                    type="password"
                    autoComplete={
                      authMode === 'login' ? 'current-password' : 'new-password'
                    }
                    minLength={authMode === 'register' ? 8 : undefined}
                    required
                  />
                </label>
                {authMode === 'register' && (
                  <label>
                    Confirm password
                    <input
                      name="confirmPassword"
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      required
                    />
                  </label>
                )}
                {authError && <p className="auth-error" role="alert">{authError}</p>}
                <button className="auth-submit" type="submit" disabled={authBusy}>
                  {authBusy
                    ? 'Please wait...'
                    : authMode === 'login'
                      ? 'Sign in'
                      : 'Create account'}
                </button>
              </form>
              <button
                className="auth-switch"
                type="button"
                onClick={() => {
                  setAuthMode(authMode === 'login' ? 'register' : 'login')
                  setAuthError('')
                }}
              >
                {authMode === 'login'
                  ? 'New here? Create an account'
                  : 'Already have an account? Sign in'}
              </button>
            </section>
          </div>
        )}
      </main>
    </div>
  )
}

function StatCard({ icon: Icon, label, value, note }) {
  return (
    <div className="stat-card">
      <div className="stat-top">
        <span>{label}</span>
        <div className="stat-icon"><Icon size={19} /></div>
      </div>
      <strong className="stat-value">{value}</strong>
      <span className="stat-note">{note}</span>
    </div>
  )
}

function DependencyDashboard({
  user,
  workbooks,
  workbooksLoading,
  workbookNote,
  onRetry,
  onSignIn,
}) {
  const [selectedWorkbookId, setSelectedWorkbookId] = useState('')
  const [dependencyData, setDependencyData] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [cell, setCell] = useState('')
  const [toolState, setToolState] = useState({
    loading: '',
    error: '',
    path: null,
    impact: null,
  })

  useEffect(() => {
    if (!selectedWorkbookId && workbooks.length) {
      setSelectedWorkbookId(String(workbooks[0].id))
    }
  }, [selectedWorkbookId, workbooks])

  const selectedWorkbook = workbooks.find(
    (workbook) => String(workbook.id) === selectedWorkbookId
  )

  async function loadDependencies() {
    if (!selectedWorkbook) return

    setLoading(true)
    setError('')
    setDependencyData(null)
    setToolState({ loading: '', error: '', path: null, impact: null })

    try {
      await extractWorkbookDependencies(selectedWorkbook.id)
      const [dependencies, graph, circular] = await Promise.all([
        getWorkbookDependencies(selectedWorkbook.id),
        getWorkbookDependencyGraph(selectedWorkbook.id),
        getCircularDependencies(selectedWorkbook.id),
      ])
      setDependencyData({ dependencies, graph, circular })
    } catch (requestError) {
      console.error(`Unable to load dependencies for "${selectedWorkbook.name}":`, requestError)
      setError(requestError.message || 'Unable to analyze this workbook’s dependencies.')
    } finally {
      setLoading(false)
    }
  }

  async function runDependencyTool(event, tool) {
    event.preventDefault()
    if (!selectedWorkbook) return

    setToolState((current) => ({
      ...current,
      loading: tool,
      error: '',
      [tool]: null,
    }))

    try {
      const result = tool === 'path'
        ? await getDependencyPath(selectedWorkbook.id, cell.trim())
        : await getDependencyImpact(selectedWorkbook.id, cell.trim())
      setToolState((current) => ({
        ...current,
        loading: '',
        [tool]: result,
      }))
    } catch (requestError) {
      console.error(`Unable to run dependency ${tool} analysis:`, requestError)
      setToolState((current) => ({
        ...current,
        loading: '',
        error: requestError.message || `Unable to run ${tool} analysis.`,
      }))
    }
  }

  if (!user) {
    return (
      <div className="panel library-empty">
        <div className="empty-icon"><GitBranch size={24} /></div>
        <strong>Sign in to analyze workbook dependencies</strong>
        <span>Your spreadsheet relationships are private to your account.</span>
        <button className="primary-button" type="button" onClick={onSignIn}>
          Sign in
        </button>
      </div>
    )
  }

  if (workbooksLoading && !workbooks.length) {
    return (
      <div className="panel library-empty" role="status">
        <LoaderCircle size={23} />
        <span>Loading your workbooks...</span>
      </div>
    )
  }

  if (workbookNote === 'Unable to load workbooks') {
    return (
      <div className="panel library-empty" role="alert">
        <strong>Unable to load your workbooks</strong>
        <span>Please check your connection and try again.</span>
        <button className="primary-button" type="button" onClick={onRetry}>
          Retry
        </button>
      </div>
    )
  }

  if (!workbooks.length) {
    return (
      <div className="panel library-empty">
        <div className="empty-icon"><FileSpreadsheet size={24} /></div>
        <strong>No workbooks to analyze yet</strong>
        <span>Upload a workbook to discover its cell relationships.</span>
      </div>
    )
  }

  const dependencies = dependencyData?.dependencies?.dependencies ?? []
  const graphNodes = dependencyData?.graph?.nodes ?? []
  const circularDependencies = dependencyData?.circular?.circular_dependencies ?? []
  const cells = graphNodes.map((node) => node.id)

  return (
    <section className="dependency-dashboard" aria-label="Dependency analysis dashboard">
      <div className="panel dependency-toolbar">
        <div>
          <label htmlFor="dependency-workbook">Workbook</label>
          <select
            id="dependency-workbook"
            value={selectedWorkbookId}
            onChange={(event) => {
              setSelectedWorkbookId(event.target.value)
              setDependencyData(null)
              setError('')
              setToolState({ loading: '', error: '', path: null, impact: null })
            }}
            disabled={loading}
          >
            <option value="">Choose a workbook</option>
            {workbooks.map((workbook) => (
              <option key={workbook.id} value={workbook.id}>{workbook.name}</option>
            ))}
          </select>
        </div>
        <button
          className="primary-button"
          type="button"
          onClick={loadDependencies}
          disabled={!selectedWorkbook || loading}
        >
          {loading ? <><LoaderCircle size={16} /> Analyzing...</> : <><GitBranch size={16} /> Analyze dependencies</>}
        </button>
      </div>

      {error && <p className="dependency-error" role="alert">{error}</p>}

      <div className="stats-grid dependency-stats-grid">
        <StatCard
          icon={GitBranch}
          label="Relationships"
          value={dependencyData ? dependencyData.dependencies.dependency_count : '—'}
          note={dependencyData ? 'Cell relationships found' : 'Analyze a workbook to begin'}
        />
        <StatCard
          icon={AlertTriangle}
          label="Circular dependencies"
          value={dependencyData ? dependencyData.circular.circular_dependency_count : '—'}
          note={dependencyData
            ? dependencyData.circular.has_circular_dependencies
              ? 'Cycles detected'
              : 'No cycles detected'
            : 'Analyze a workbook to begin'}
        />
      </div>

      <section className="panel dependency-graph-panel">
        <div className="panel-heading">
          <div>
            <h2>Cell dependency graph</h2>
            <p>
              {dependencyData
                ? `${dependencyData.graph.node_count} cells · ${dependencyData.graph.edge_count} connections`
                : 'Map relationships between formula cells and referenced cells.'}
            </p>
          </div>
          <GitBranch size={19} />
        </div>
        {loading ? (
          <div className="dependency-empty" role="status">
            <LoaderCircle size={20} /> Extracting workbook relationships...
          </div>
        ) : !dependencyData ? (
          <div className="dependency-empty">
            Choose a workbook and analyze it to view the cell relationship graph.
          </div>
        ) : dependencies.length ? (
          <>
            <div className="dependency-edge-list">
              {dependencies.slice(0, 8).map((dependency) => (
                <div
                  className="dependency-edge"
                  key={`${dependency.id}-${dependency.source_cell}-${dependency.target_cell}`}
                >
                  <span className="dependency-cell">
                    {dependency.target_worksheet}!{dependency.target_cell}
                  </span>
                  <ArrowDownRight size={16} aria-label="feeds into" />
                  <span className="dependency-cell">
                    {dependency.source_worksheet}!{dependency.source_cell}
                  </span>
                </div>
              ))}
            </div>
            {dependencies.length > 8 && (
              <p className="dependency-list-note">
                Showing 8 of {dependencies.length} relationships.
              </p>
            )}
          </>
        ) : (
          <div className="dependency-empty">
            No cell relationships were found in this workbook.
          </div>
        )}
      </section>

      <div className="dependency-tools-grid">
        <section className="panel dependency-tool-panel">
          <div className="panel-heading">
            <div>
              <h2>Trace dependency paths</h2>
              <p>Find cells that depend directly or indirectly on a cell.</p>
            </div>
            <ArrowDownRight size={19} />
          </div>
          <form onSubmit={(event) => runDependencyTool(event, 'path')}>
            <label htmlFor="dependency-path-cell">Cell reference</label>
            <input
              id="dependency-path-cell"
              type="text"
              list="dependency-cells"
              placeholder="e.g. Sales!B2"
              value={cell}
              onChange={(event) => setCell(event.target.value)}
              required
              disabled={!dependencyData || toolState.loading !== ''}
            />
            <button
              className="secondary-button"
              type="submit"
              disabled={!dependencyData || toolState.loading !== ''}
            >
              {toolState.loading === 'path' ? 'Tracing...' : 'Trace paths'}
            </button>
          </form>
          {toolState.path && (
            <div className="dependency-result" role="status">
              <strong>{toolState.path.affected_count} affected cells</strong>
              {toolState.path.affected_cells.length ? (
                <ul>
                  {toolState.path.affected_cells.map((affectedCell) => (
                    <li key={affectedCell}>{affectedCell}</li>
                  ))}
                </ul>
              ) : <p>No downstream dependencies found for {toolState.path.cell}.</p>}
            </div>
          )}
        </section>

        <section className="panel dependency-tool-panel">
          <div className="panel-heading">
            <div>
              <h2>Impact analysis</h2>
              <p>Separate direct and indirect effects of a cell.</p>
            </div>
            <Activity size={19} />
          </div>
          <form onSubmit={(event) => runDependencyTool(event, 'impact')}>
            <label htmlFor="dependency-impact-cell">Cell reference</label>
            <input
              id="dependency-impact-cell"
              type="text"
              list="dependency-cells"
              placeholder="e.g. Sales!B2"
              value={cell}
              onChange={(event) => setCell(event.target.value)}
              required
              disabled={!dependencyData || toolState.loading !== ''}
            />
            <button
              className="secondary-button"
              type="submit"
              disabled={!dependencyData || toolState.loading !== ''}
            >
              {toolState.loading === 'impact' ? 'Analyzing...' : 'Analyze impact'}
            </button>
          </form>
          {toolState.impact && (
            <div className="dependency-result" role="status">
              <strong>{toolState.impact.total_affected_count} affected cells</strong>
              {!toolState.impact.cell_found && (
                <p>{toolState.impact.cell} was not found in the dependency graph.</p>
              )}
              {toolState.impact.cell_found && (
                <p>
                  {toolState.impact.direct_count} direct · {toolState.impact.indirect_count} indirect
                </p>
              )}
            </div>
          )}
        </section>

        <section className="panel dependency-tool-panel circular-panel">
          <div className="panel-heading">
            <div>
              <h2>Circular dependency detection</h2>
              <p>Review any cell cycles detected in this workbook.</p>
            </div>
            <AlertTriangle size={19} />
          </div>
          {!dependencyData ? (
            <div className="dependency-empty">Analyze a workbook to check for circular dependencies.</div>
          ) : circularDependencies.length ? (
            <ul className="dependency-cycle-list">
              {circularDependencies.map((cycle, index) => (
                <li key={`${index}-${cycle.join('-')}`}>{cycle.join(' → ')}</li>
              ))}
            </ul>
          ) : (
            <div className="dependency-empty">No circular dependencies detected.</div>
          )}
        </section>
      </div>

      <datalist id="dependency-cells">
        {cells.map((dependencyCell) => (
          <option key={dependencyCell} value={dependencyCell} />
        ))}
      </datalist>
      {toolState.error && <p className="dependency-error" role="alert">{toolState.error}</p>}
    </section>
  )
}

function FormulaDashboard({
  user,
  workbooks,
  workbooksLoading,
  workbookNote,
  onRetry,
  onSignIn,
}) {
  const [selectedWorkbookId, setSelectedWorkbookId] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const activeWorkbookId = selectedWorkbookId || String(workbooks[0]?.id ?? '')
  const selectedWorkbook = workbooks.find(
    (workbook) => String(workbook.id) === activeWorkbookId
  )
  const formulas = analysis?.formulaList?.formulas ?? []
  const formulasByWorksheet = formulas.reduce((grouped, formula) => {
    const worksheetName = formula.worksheet_name || 'Unknown worksheet'
    if (!grouped[worksheetName]) grouped[worksheetName] = []
    grouped[worksheetName].push(formula)
    return grouped
  }, {})
  const worksheetNames = [
    ...new Set([
      ...(selectedWorkbook?.worksheets ?? []).map((worksheet) => worksheet.name),
      ...Object.keys(formulasByWorksheet),
    ]),
  ]
  const worksheetDistribution = worksheetNames.map((name) => ({
    name,
    formulas: formulasByWorksheet[name] ?? [],
  }))
  const maximumWorksheetFormulaCount = Math.max(
    1,
    ...worksheetDistribution.map((worksheet) => worksheet.formulas.length)
  )
  const patternGroups = analysis?.patterns?.pattern_groups ?? []
  const unusualFindings = analysis?.inconsistent?.findings ?? []

  async function runAnalysis() {
    if (!selectedWorkbook) return

    setLoading(true)
    setAnalysis(null)
    setError('')

    try {
      await extractWorkbookFormulas(selectedWorkbook.id)
      const [formulaList, patterns, inconsistent] = await Promise.all([
        getWorkbookFormulas(selectedWorkbook.id),
        getFormulaPatterns(selectedWorkbook.id),
        getInconsistentFormulas(selectedWorkbook.id),
      ])
      setAnalysis({ formulaList, patterns, inconsistent })
    } catch (requestError) {
      console.error(`Unable to analyze formulas for "${selectedWorkbook.name}":`, requestError)
      setError(requestError.message || 'Unable to analyze this workbook.')
    } finally {
      setLoading(false)
    }
  }

  if (!user) {
    return (
      <div className="panel library-empty">
        <div className="empty-icon"><BarChart3 size={24} /></div>
        <strong>Sign in to analyze workbook formulas</strong>
        <span>Your spreadsheet formula records are private to your account.</span>
        <button className="primary-button" type="button" onClick={onSignIn}>
          Sign in
        </button>
      </div>
    )
  }

  if (workbooksLoading && !workbooks.length) {
    return (
      <div className="panel library-empty" role="status">
        <LoaderCircle size={23} />
        <span>Loading your workbooks...</span>
      </div>
    )
  }

  if (workbookNote === 'Unable to load workbooks') {
    return (
      <div className="panel library-empty" role="alert">
        <strong>Unable to load your workbooks</strong>
        <span>Please check your connection and try again.</span>
        <button className="primary-button" type="button" onClick={onRetry}>
          Retry
        </button>
      </div>
    )
  }

  if (!workbooks.length) {
    return (
      <div className="panel library-empty">
        <div className="empty-icon"><FileSpreadsheet size={24} /></div>
        <strong>No workbooks to analyze yet</strong>
        <span>Upload a workbook to inspect its formulas.</span>
      </div>
    )
  }

  const formulaCount = analysis
    ? analysis.formulaList.formula_count ?? formulas.length
    : '—'
  const worksheetCount = analysis ? worksheetNames.length : '—'

  return (
    <section className="formula-dashboard" aria-label="Formula analysis dashboard">
      <div className="panel formula-toolbar">
        <div>
          <label htmlFor="formula-workbook">Workbook</label>
          <select
            id="formula-workbook"
            value={activeWorkbookId}
            onChange={(event) => {
              setSelectedWorkbookId(event.target.value)
              setAnalysis(null)
              setError('')
            }}
            disabled={loading}
          >
            {workbooks.map((workbook) => (
              <option key={workbook.id} value={workbook.id}>{workbook.name}</option>
            ))}
          </select>
        </div>
        <button
          className="primary-button"
          type="button"
          onClick={() => runAnalysis()}
          disabled={!selectedWorkbook || loading}
        >
          {loading
            ? <><LoaderCircle size={16} /> Extracting...</>
            : <><BarChart3 size={16} /> Extract and analyze formulas</>}
        </button>
      </div>

      {error && <p className="dependency-error" role="alert">{error}</p>}

      <div className="stats-grid formula-stats-grid">
        <StatCard
          icon={BarChart3}
          label="Total formulas"
          value={formulaCount}
          note={analysis ? 'Formula records extracted' : 'Extract formulas to begin'}
        />
        <StatCard
          icon={Files}
          label="Worksheets"
          value={worksheetCount}
          note={analysis ? 'Worksheets in this workbook' : 'Available in selected workbook'}
        />
      </div>

      {loading && (
        <div className="panel analysis-progress" role="status">
          <LoaderCircle size={23} />
          <span>Extracting formulas and comparing formula structures...</span>
        </div>
      )}

      {analysis ? (
        <>
          <section className="panel formula-distribution">
            <div className="panel-heading">
              <div>
                <h2>Formula distribution</h2>
                <p>Formula records grouped by worksheet</p>
              </div>
              <Files size={19} />
            </div>
            {worksheetDistribution.length ? (
              <div className="formula-distribution-list">
                {worksheetDistribution.map((worksheet) => (
                  <div className="formula-distribution-row" key={worksheet.name}>
                    <span title={worksheet.name}>{worksheet.name}</span>
                    <div
                      className="formula-distribution-track"
                      role="img"
                      aria-label={`${worksheet.formulas.length} formulas in ${worksheet.name}`}
                    >
                      <span
                        style={{
                          width: `${(worksheet.formulas.length / maximumWorksheetFormulaCount) * 100}%`,
                        }}
                      />
                    </div>
                    <strong>{worksheet.formulas.length}</strong>
                  </div>
                ))}
              </div>
            ) : (
              <p className="no-findings">No worksheet formula distribution is available.</p>
            )}
          </section>

          <section className="panel formula-records-panel">
            <div className="panel-heading">
              <div>
                <h2>Formula records by worksheet</h2>
                <p>Cell addresses and original formulas from the selected workbook.</p>
              </div>
              <FileSpreadsheet size={19} />
            </div>
            {worksheetDistribution.some((worksheet) => worksheet.formulas.length) ? (
              <div className="formula-sheets-list">
                {worksheetDistribution.map((worksheet) => (
                  <section className="formula-sheet" key={worksheet.name}>
                    <div className="formula-sheet-heading">
                      <h3>{worksheet.name}</h3>
                      <span>{worksheet.formulas.length} formulas</span>
                    </div>
                    {worksheet.formulas.length ? (
                      <div className="formula-table-wrap">
                        <table className="formula-table">
                          <thead>
                            <tr>
                              <th scope="col">Cell</th>
                              <th scope="col">Original formula</th>
                            </tr>
                          </thead>
                          <tbody>
                            {worksheet.formulas.map((formula) => (
                              <tr key={formula.id}>
                                <td>{formula.cell_address}</td>
                                <td><code>{formula.formula_text}</code></td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ) : (
                      <p className="no-findings">No formulas were found on this worksheet.</p>
                    )}
                  </section>
                ))}
              </div>
            ) : (
              <p className="no-findings">No formulas were found in this workbook.</p>
            )}
          </section>

          <section className="panel formula-patterns-panel">
            <div className="panel-heading">
              <div>
                <h2>Formula pattern comparison</h2>
                <p>
                  {analysis.patterns.groups_with_multiple_patterns ?? 0} worksheet columns
                  {' '}contain multiple formula structures.
                </p>
              </div>
              <GitBranch size={19} />
            </div>
            {patternGroups.length ? (
              <div className="formula-pattern-groups">
                {patternGroups.map((group) => (
                  <article
                    className={`formula-pattern-group ${group.has_multiple_patterns ? 'multiple-patterns' : ''}`}
                    key={`${group.worksheet}-${group.column}`}
                  >
                    <div className="formula-pattern-heading">
                      <strong>{group.worksheet} · Column {group.column}</strong>
                      <span>{group.pattern_count} {group.pattern_count === 1 ? 'pattern' : 'patterns'}</span>
                    </div>
                    <div className="formula-pattern-list">
                      {group.patterns.map((pattern) => (
                        <div className="formula-pattern" key={`${group.worksheet}-${group.column}-${pattern.pattern}`}>
                          <div>
                            <code>{pattern.pattern}</code>
                            <span>{pattern.count} {pattern.count === 1 ? 'cell' : 'cells'}</span>
                          </div>
                          <small>
                            {pattern.cells.slice(0, 6).join(', ')}
                            {pattern.cells.length > 6 ? ` and ${pattern.cells.length - 6} more` : ''}
                          </small>
                        </div>
                      ))}
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="no-findings">No formula patterns were found.</p>
            )}
          </section>

          <section className="panel formula-unusual-panel">
            <div className="panel-heading">
              <div>
                <h2>Unusual formula structures</h2>
                <p>Formulas that differ from the dominant pattern in their worksheet column.</p>
              </div>
              <AlertTriangle size={19} />
            </div>
            {unusualFindings.length ? (
              <div className="finding-list">
                {unusualFindings.map((finding) => (
                  <article className="finding-card" key={`${finding.worksheet}-${finding.cell}`}>
                    <div className="finding-cell">
                      <strong>{finding.worksheet}!{finding.cell}</strong>
                      <span className="severity-review">Review</span>
                    </div>
                    <div className="finding-field">
                      <span>Original formula</span>
                      <code>{finding.formula || 'Formula unavailable'}</code>
                    </div>
                    <div className="finding-patterns">
                      <div className="finding-field">
                        <span>Expected pattern</span>
                        <code>{finding.expected_pattern || 'Not available'}</code>
                      </div>
                      <div className="finding-field">
                        <span>Detected pattern</span>
                        <code>{finding.detected_pattern || 'Not available'}</code>
                      </div>
                    </div>
                    <div className="finding-field">
                      <span>Why it was flagged</span>
                      <p>{finding.reason}</p>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <p className="no-findings">No unusual formula structures were flagged.</p>
            )}
          </section>
        </>
      ) : !loading && (
        <div className="panel anomaly-prompt">
          <div className="empty-icon"><BarChart3 size={24} /></div>
          <strong>Extract formulas to explore this workbook</strong>
          <span>Formula records, patterns, and unusual structures will appear here.</span>
        </div>
      )}
    </section>
  )
}

function DataQualityDashboard({
  user,
  workbooks,
  workbooksLoading,
  workbookNote,
  onRetry,
  onSignIn,
}) {
  const [selectedWorkbookId, setSelectedWorkbookId] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [selectedDuplicateColumns, setSelectedDuplicateColumns] = useState([])
  const [outlierMethod, setOutlierMethod] = useState('iqr')
  const [missingThreshold, setMissingThreshold] = useState('50')
  const [columnSearch, setColumnSearch] = useState('')

  const activeWorkbookId = selectedWorkbookId || String(workbooks[0]?.id ?? '')
  const selectedWorkbook = workbooks.find(
    (workbook) => String(workbook.id) === activeWorkbookId
  )
  const scannedDuplicateColumns = analysis?.selected_duplicate_columns ?? []
  const duplicateSelectionChanged = Boolean(analysis) && (
    selectedDuplicateColumns.length !== scannedDuplicateColumns.length
    || selectedDuplicateColumns.some(
      (column) => !scannedDuplicateColumns.includes(column)
    )
  )

  async function runAnalysis(duplicateColumns = selectedDuplicateColumns) {
    if (!selectedWorkbook) return

    setLoading(true)
    setAnalysis(null)
    setError('')

    try {
      setAnalysis(await getWorkbookDataQuality(selectedWorkbook.id, {
        duplicateColumns,
        outlierMethod,
        missingThreshold: Number(missingThreshold),
      }))
    } catch (requestError) {
      console.error(
        `Unable to analyze data quality for "${selectedWorkbook.name}":`,
        requestError
      )
      setError(requestError.message || 'Unable to analyze this workbook.')
    } finally {
      setLoading(false)
    }
  }

  if (!user) {
    return (
      <div className="panel library-empty">
        <div className="empty-icon"><ClipboardCheck size={24} /></div>
        <strong>Sign in to review workbook data quality</strong>
        <span>Your spreadsheet analysis is private to your account.</span>
        <button className="primary-button" type="button" onClick={onSignIn}>
          Sign in
        </button>
      </div>
    )
  }

  if (workbooksLoading && !workbooks.length) {
    return (
      <div className="panel library-empty" role="status">
        <LoaderCircle size={23} />
        <span>Loading your workbooks...</span>
      </div>
    )
  }

  if (workbookNote === 'Unable to load workbooks') {
    return (
      <div className="panel library-empty" role="alert">
        <strong>Unable to load your workbooks</strong>
        <span>Please check your connection and try again.</span>
        <button className="primary-button" type="button" onClick={onRetry}>
          Retry
        </button>
      </div>
    )
  }

  if (!workbooks.length) {
    return (
      <div className="panel library-empty">
        <div className="empty-icon"><FileSpreadsheet size={24} /></div>
        <strong>No workbooks to scan yet</strong>
        <span>Upload a workbook to look for data quality review points.</span>
      </div>
    )
  }

  return (
    <section className="quality-dashboard" aria-label="Data quality analysis">
      <div className="panel formula-toolbar quality-toolbar">
        <div className="quality-toolbar-controls">
          <div>
            <label htmlFor="quality-workbook">Workbook</label>
            <select
              id="quality-workbook"
              value={activeWorkbookId}
              onChange={(event) => {
                setSelectedWorkbookId(event.target.value)
                setAnalysis(null)
                setSelectedDuplicateColumns([])
                setColumnSearch('')
                setError('')
              }}
              disabled={loading}
            >
              {workbooks.map((workbook) => (
                <option key={workbook.id} value={workbook.id}>{workbook.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="quality-outlier-method">Numerical outlier method</label>
            <select
              id="quality-outlier-method"
              value={outlierMethod}
              onChange={(event) => setOutlierMethod(event.target.value)}
              disabled={loading}
            >
              <option value="iqr">IQR (1.5xIQR)</option>
              <option value="zscore">Z-score (3 standard deviations)</option>
              <option value="modified_zscore">Modified Z-score (3.5)</option>
            </select>
          </div>
          <div>
            <label htmlFor="quality-missing-threshold">High missingness threshold</label>
            <select
              id="quality-missing-threshold"
              value={missingThreshold}
              onChange={(event) => setMissingThreshold(event.target.value)}
              disabled={loading}
            >
              <option value="25">25% blank</option>
              <option value="50">50% blank</option>
              <option value="75">75% blank</option>
            </select>
          </div>
        </div>
        <button
          className="primary-button"
          type="button"
          onClick={() => runAnalysis()}
          disabled={!selectedWorkbook || loading}
        >
          {loading
            ? <><LoaderCircle size={16} /> Scanning...</>
            : <><ClipboardCheck size={16} /> Run data quality scan</>}
        </button>
      </div>

      {error && <p className="dependency-error" role="alert">{error}</p>}

      <div className="stats-grid quality-stats-grid">
        <StatCard
          icon={Files}
          label="Possible duplicates"
          value={analysis?.summary.duplicate_records ?? '—'}
          note={analysis ? 'Repeated full rows to review' : 'Scan to inspect records'}
        />
        <StatCard
          icon={AlertTriangle}
          label="Missing values"
          value={analysis?.summary.missing_values ?? '—'}
          note={analysis ? 'Blank cells in populated rows' : 'Scan to inspect blanks'}
        />
        <StatCard
          icon={FileSpreadsheet}
          label="Possible invalid dates"
          value={analysis?.summary.invalid_dates ?? '—'}
          note={analysis ? 'Date-like fields to verify' : 'Scan date-dominant columns'}
        />
        <StatCard
          icon={ShieldCheck}
          label="Type inconsistencies"
          value={analysis?.summary.inconsistent_types ?? '—'}
          note={analysis ? 'Values differing from column patterns' : 'Scan to compare types'}
        />
        <StatCard
          icon={BarChart3}
          label="Numerical outliers"
          value={analysis?.summary.numeric_outliers ?? '—'}
          note={analysis ? 'Unusual values to investigate' : 'Scan numerical columns'}
        />
      </div>

      {loading && (
        <div className="panel analysis-progress" role="status">
          <LoaderCircle size={23} />
          <span>Reviewing populated rows, column types, dates, and numerical ranges...</span>
        </div>
      )}

      {analysis ? (
        <>
          <section className="panel duplicate-column-panel">
            <div className="panel-heading">
              <div>
                <h2>Check repeated values in identifier columns</h2>
                <p>Select columns such as customer IDs, invoice numbers, or product codes. Repeats may be valid.</p>
              </div>
            </div>
            <label className="quality-column-search">
              <span>Find a column</span>
              <input
                type="search"
                value={columnSearch}
                onChange={(event) => setColumnSearch(event.target.value)}
                placeholder="Search column names or letters"
              />
            </label>
            <div className="quality-column-sheets">
              {analysis.worksheets.map((worksheet) => {
                const searchTerm = columnSearch.trim().toLocaleLowerCase()
                const matchingColumns = worksheet.columns.filter((column) => (
                  !searchTerm
                  || column.name.toLocaleLowerCase().includes(searchTerm)
                  || column.letter.toLocaleLowerCase().includes(searchTerm)
                ))
                const visibleColumns = matchingColumns.slice(0, 40)
                return (
                  <fieldset className="quality-column-sheet" key={worksheet.name}>
                    <legend>{worksheet.name}</legend>
                    <div className="quality-column-options">
                      {visibleColumns.map((column) => (
                        <label className="quality-column-option" key={column.token}>
                          <input
                            type="checkbox"
                            checked={selectedDuplicateColumns.includes(column.token)}
                            onChange={(event) => {
                              setSelectedDuplicateColumns((current) => (
                                event.target.checked
                                  ? [...new Set([...current, column.token])]
                                  : current.filter((token) => token !== column.token)
                              ))
                            }}
                          />
                          <span>
                            <strong>{column.name}</strong>
                            <small>
                              {column.letter} · {column.populated_count} values · {column.duplicate_count} repeats in last scan
                            </small>
                          </span>
                        </label>
                      ))}
                    </div>
                    {matchingColumns.length > visibleColumns.length && (
                      <p className="quality-column-limit">
                        Showing 40 matches. Search to narrow the list.
                      </p>
                    )}
                    {!matchingColumns.length && (
                      <p className="quality-column-limit">No columns match this search.</p>
                    )}
                  </fieldset>
                )
              })}
            </div>
            <div className="quality-column-actions">
              <span>{selectedDuplicateColumns.length} column(s) selected</span>
              <button
                className="secondary-button"
                type="button"
                onClick={() => setSelectedDuplicateColumns([])}
                disabled={!selectedDuplicateColumns.length || loading}
              >
                Clear selection
              </button>
              <button
                className="secondary-button"
                type="button"
                onClick={() => runAnalysis(selectedDuplicateColumns)}
                disabled={
                  loading
                  || (!selectedDuplicateColumns.length && !duplicateSelectionChanged)
                }
              >
                {loading
                  ? <><LoaderCircle size={15} /> Checking...</>
                  : selectedDuplicateColumns.length
                    ? 'Check selected columns'
                    : 'Clear column checks'}
              </button>
            </div>
          </section>

          {(analysis.outlier_method !== outlierMethod
            || analysis.missing_threshold_percent !== Number(missingThreshold)
            || duplicateSelectionChanged) && (
            <p className="quality-pending-settings" role="status">
              Analysis settings changed. Run the scan again to apply the selected method and threshold.
            </p>
          )}

          <div className="panel quality-methodology">
            <ShieldCheck size={20} />
            <div>
              <strong>Review prompts, not automatic verdicts</strong>
              <p>{analysis.methodology}</p>
            </div>
          </div>

          <section className="panel quality-worksheet-summary">
            <div className="panel-heading">
              <div>
                <h2>Worksheet scan</h2>
                <p>Data rows reviewed and possible findings per worksheet.</p>
              </div>
            </div>
            <div className="quality-worksheet-grid">
              {analysis.worksheets.map((worksheet) => {
                const findingCount = Object.values(worksheet.counts)
                  .reduce((total, count) => total + count, 0)
                return (
                  <div className="quality-worksheet-card" key={worksheet.name}>
                    <strong>{worksheet.name}</strong>
                    <span>{worksheet.rows_analyzed} data rows</span>
                    <span>{findingCount} review {findingCount === 1 ? 'point' : 'points'}</span>
                  </div>
                )
              })}
            </div>
          </section>

          <div className="anomaly-findings-grid quality-findings-grid">
            {dataQualityCategories.map((category) => (
              <DataQualityCategory
                key={category.key}
                category={category}
                count={analysis.summary[category.key]}
                findings={analysis.findings.filter(
                  (finding) => finding.type === category.key
                )}
              />
            ))}
          </div>
          {analysis.findings_truncated && (
            <p className="quality-truncation-note" role="status">
              Showing the first {analysis.finding_limit} review points. Summary counts include all findings.
            </p>
          )}
        </>
      ) : !loading && (
        <div className="panel anomaly-prompt">
          <div className="empty-icon"><ClipboardCheck size={24} /></div>
          <strong>Run a scan to review workbook data quality</strong>
          <span>Potential duplicates, blanks, type differences, dates, and outliers will be explained here.</span>
        </div>
      )}
    </section>
  )
}

function DataQualityCategory({ category, count, findings }) {
  return (
    <section className="panel anomaly-category quality-category">
      <div className="panel-heading anomaly-category-heading">
        <div>
          <h2>{category.title}</h2>
          <p>{category.description}</p>
        </div>
        <span className="anomaly-category-count">{count}</span>
      </div>
      {findings.length ? (
        <div className="finding-list">
          {findings.map((finding, index) => (
            <article
              className="finding-card"
              key={`${finding.worksheet}-${finding.cell}-${finding.type}-${index}`}
            >
              <div className="finding-cell">
                <strong>
                  {finding.type === 'high_missing_columns'
                    ? `${finding.worksheet}!Column ${finding.column_letter}`
                    : `${finding.worksheet}!${finding.range || finding.cell}`}
                </strong>
                <span className="severity-review">Review</span>
              </div>
              {finding.value && (
                <div className="finding-field">
                  <span>{finding.type === 'duplicate_records' ? 'Match' : 'Value'}</span>
                  <code>{finding.value}</code>
                </div>
              )}
              <div className="finding-field">
                <span>Why it was flagged</span>
                <p>{finding.reason}</p>
              </div>
            </article>
          ))}
        </div>
      ) : count > 0 ? (
        <p className="no-findings">More findings were omitted at the display limit.</p>
      ) : (
        <p className="no-findings">{category.emptyMessage}</p>
      )}
    </section>
  )
}

function AnomalyDashboard({
  user,
  workbooks,
  workbooksLoading,
  workbookNote,
  onRetry,
  onSignIn,
}) {
  const [selectedWorkbookId, setSelectedWorkbookId] = useState('')
  const [analysis, setAnalysis] = useState(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const activeWorkbookId = selectedWorkbookId || String(workbooks[0]?.id ?? '')

  const selectedWorkbook = workbooks.find(
    (workbook) => String(workbook.id) === activeWorkbookId
  )

  async function runAnalysis() {
    if (!selectedWorkbook) return

    setLoading(true)
    setAnalysis(null)
    setError('')

    try {
      await extractWorkbookFormulas(selectedWorkbook.id)
      const [hardcoded, missing, inconsistent, broken] = await Promise.all([
        getHardcodedValues(selectedWorkbook.id),
        getMissingFormulas(selectedWorkbook.id),
        getInconsistentFormulas(selectedWorkbook.id),
        getBrokenReferences(selectedWorkbook.id),
      ])
      setAnalysis({ hardcoded, missing, inconsistent, broken })
    } catch (requestError) {
      console.error(`Unable to analyze anomalies for "${selectedWorkbook.name}":`, requestError)
      setError(requestError.message || 'Unable to analyze this workbook.')
    } finally {
      setLoading(false)
    }
  }

  if (!user) {
    return (
      <div className="panel library-empty">
        <div className="empty-icon"><AlertTriangle size={24} /></div>
        <strong>Sign in to analyze workbook anomalies</strong>
        <span>Your spreadsheet analysis is private to your account.</span>
        <button className="primary-button" type="button" onClick={onSignIn}>
          Sign in
        </button>
      </div>
    )
  }

  if (workbooksLoading && !workbooks.length) {
    return (
      <div className="panel library-empty" role="status">
        <LoaderCircle size={23} />
        <span>Loading your workbooks...</span>
      </div>
    )
  }

  if (workbookNote === 'Unable to load workbooks') {
    return (
      <div className="panel library-empty" role="alert">
        <strong>Unable to load your workbooks</strong>
        <span>Please check your connection and try again.</span>
        <button className="primary-button" type="button" onClick={onRetry}>
          Retry
        </button>
      </div>
    )
  }

  if (!workbooks.length) {
    return (
      <div className="panel library-empty">
        <div className="empty-icon"><FileSpreadsheet size={24} /></div>
        <strong>No workbooks to analyze yet</strong>
        <span>Upload a workbook to inspect its formulas and values.</span>
      </div>
    )
  }

  return (
    <section className="anomaly-dashboard" aria-label="Anomaly detection dashboard">
      <div className="panel dependency-toolbar">
        <div>
          <label htmlFor="anomaly-workbook">Workbook</label>
          <select
            id="anomaly-workbook"
            value={activeWorkbookId}
            onChange={(event) => {
              setSelectedWorkbookId(event.target.value)
              setAnalysis(null)
              setError('')
            }}
            disabled={loading}
          >
            {workbooks.map((workbook) => (
              <option key={workbook.id} value={workbook.id}>{workbook.name}</option>
            ))}
          </select>
        </div>
        <button
          className="primary-button"
          type="button"
          onClick={runAnalysis}
          disabled={!selectedWorkbook || loading}
        >
          {loading
            ? <><LoaderCircle size={16} /> Analyzing...</>
            : <><AlertTriangle size={16} /> Run anomaly analysis</>}
        </button>
      </div>

      {error && <p className="dependency-error" role="alert">{error}</p>}

      <div className="stats-grid">
        <StatCard
          icon={Eye}
          label="Hardcoded values"
          value={analysis ? analysis.hardcoded.hardcoded_value_count : '—'}
          note={analysis ? 'Manually entered values found' : 'Identify manually entered values'}
        />
        <StatCard
          icon={FileSpreadsheet}
          label="Missing formulas"
          value={analysis ? analysis.missing.missing_formula_count : '—'}
          note={analysis ? 'Possible formula gaps found' : 'Find possible formula gaps'}
        />
        <StatCard
          icon={BarChart3}
          label="Inconsistent formulas"
          value={analysis ? analysis.inconsistent.inconsistent_formula_count : '—'}
          note={analysis ? 'Unusual formula patterns found' : 'Identify unusual formula patterns'}
        />
        <StatCard
          icon={AlertTriangle}
          label="Broken references"
          value={analysis ? analysis.broken.broken_reference_count : '—'}
          note={analysis ? 'Formulas containing #REF! found' : 'Find formulas containing #REF!'}
        />
      </div>

      {loading && (
        <div className="panel analysis-progress" role="status">
          <LoaderCircle size={23} />
          <span>Extracting formulas and checking for anomalies...</span>
        </div>
      )}

      {analysis ? (
        <div className="anomaly-findings-grid">
          <AnomalyCategory
            title="Hardcoded values"
            description="Manually entered numeric values in formula-containing columns."
            findings={analysis.hardcoded.findings}
            emptyMessage="No hardcoded values were flagged."
            kind="hardcoded"
          />
          <AnomalyCategory
            title="Missing formulas"
            description="Blank cells detected within a sequence of matching formulas."
            findings={analysis.missing.findings}
            emptyMessage="No possible formula gaps were flagged."
            kind="missing"
          />
          <AnomalyCategory
            title="Inconsistent formulas"
            description="Formulas that differ from the dominant pattern in their column."
            findings={analysis.inconsistent.findings}
            emptyMessage="No inconsistent formula patterns were flagged."
            kind="inconsistent"
          />
          <AnomalyCategory
            title="Broken references"
            description="Formulas containing a broken Excel reference (#REF!)."
            findings={analysis.broken.findings}
            emptyMessage="No broken references were found."
            kind="broken"
          />
        </div>
      ) : !loading && (
        <div className="panel anomaly-prompt">
          <div className="empty-icon"><AlertTriangle size={24} /></div>
          <strong>Run an analysis to view workbook findings</strong>
          <span>Choose a workbook to review cell-level anomalies and severity.</span>
        </div>
      )}
    </section>
  )
}

function AnomalyCategory({ title, description, findings, emptyMessage, kind }) {
  return (
    <section className="panel anomaly-category">
      <div className="panel-heading anomaly-category-heading">
        <div>
          <h2>{title}</h2>
          <p>{description}</p>
        </div>
        <span className="anomaly-category-count">{findings.length}</span>
      </div>
      {findings.length ? (
        <div className="finding-list">
          {findings.map((finding) => (
            <AnomalyFinding key={`${finding.worksheet}-${finding.cell}`} finding={finding} kind={kind} />
          ))}
        </div>
      ) : (
        <p className="no-findings">{emptyMessage}</p>
      )}
    </section>
  )
}

function AnomalyFinding({ finding, kind }) {
  const severity = finding.severity === 'high' ? 'high' : 'review'
  const severityLabel = severity === 'high' ? 'High' : 'Review'

  return (
    <article className="finding-card">
      <div className="finding-cell">
        <strong>{finding.worksheet}!{finding.cell}</strong>
        <span className={`severity-${severity}`}>{severityLabel}</span>
      </div>
      {kind === 'hardcoded' && (
        <div className="finding-field">
          <span>Entered value</span>
          <code>{String(finding.value ?? '—')}</code>
        </div>
      )}
      {kind === 'inconsistent' && (
        <>
          <div className="finding-field">
            <span>Formula</span>
            <code>{finding.formula || 'Formula unavailable'}</code>
          </div>
          <div className="finding-patterns">
            <div className="finding-field">
              <span>Expected pattern</span>
              <code>{finding.expected_pattern || 'Not available'}</code>
            </div>
            <div className="finding-field">
              <span>Detected pattern</span>
              <code>{finding.detected_pattern || 'Not available'}</code>
            </div>
          </div>
        </>
      )}
      {kind === 'broken' && (
        <div className="finding-field">
          <span>Formula</span>
          <code>{finding.formula || 'Formula unavailable'}</code>
        </div>
      )}
      <div className="finding-field">
        <span>Why it was flagged</span>
        <p>{finding.reason}</p>
      </div>
    </article>
  )
}

function WorkbookDetails({ workbook }) {
  const worksheets = workbook.worksheets || []
  const totalCells = worksheets.reduce(
    (total, worksheet) => total + (Number(worksheet.cell_count) || 0),
    0
  )

  return (
    <div className="workbook-detail-content">
      <section className="panel workbook-information">
        <div className="panel-heading">
          <div>
            <h2>Workbook information</h2>
            <p>File and workbook summary</p>
          </div>
          <FileSpreadsheet size={19} />
        </div>
        <dl className="workbook-info-grid">
          <DetailItem label="Workbook name" value={workbook.name} />
          <DetailItem label="Uploaded" value={formatUploadDate(workbook.uploaded_at)} />
          <DetailItem label="File size" value={formatFileSize(workbook.file_size)} />
          <DetailItem label="Status" value={formatStatus(workbook.status)} />
          <DetailItem label="Worksheets" value={formatCount(worksheets.length)} />
          <DetailItem label="Total formulas" value={formatCount(getFormulaCount(workbook))} />
          <DetailItem label="Total cells" value={formatCount(totalCells)} />
        </dl>
      </section>

      <section className="workbook-worksheets">
        <div className="library-heading">
          <div>
            <h2>Worksheets</h2>
            <p>Worksheet dimensions and formula totals</p>
          </div>
          <span>{formatCount(worksheets.length)} {worksheets.length === 1 ? 'sheet' : 'sheets'}</span>
        </div>
        {worksheets.length ? (
          <div className="panel workbook-table-panel">
            <div className="workbook-table-wrap">
              <table className="workbook-table worksheet-detail-table">
                <thead>
                  <tr>
                    <th scope="col">Worksheet name</th>
                    <th scope="col">Rows</th>
                    <th scope="col">Columns</th>
                    <th scope="col">Formulas</th>
                    <th scope="col">Total cells</th>
                  </tr>
                </thead>
                <tbody>
                  {worksheets.map((worksheet) => (
                    <tr key={worksheet.id}>
                      <td className="workbook-name">{worksheet.name}</td>
                      <td>{formatCount(worksheet.max_row)}</td>
                      <td>{formatCount(worksheet.max_column)}</td>
                      <td>{formatCount(worksheet.formula_count)}</td>
                      <td>{formatCount(worksheet.cell_count)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="panel library-empty">
            <span>No worksheet information is available for this workbook.</span>
          </div>
        )}
      </section>
    </div>
  )
}

function DetailItem({ label, value }) {
  return (
    <div className="workbook-info-item">
      <dt>{label}</dt>
      <dd>{value || '—'}</dd>
    </div>
  )
}

function WorkbookLibrary({
  user,
  workbooks,
  loading,
  note,
  onRetry,
  analyzingWorkbookId,
  onSignIn,
  onView,
  onAnalyze,
  onDelete,
}) {
  if (!user) {
    return (
      <div className="panel library-empty">
        <div className="empty-icon"><Files size={24} /></div>
        <strong>Sign in to view your workbook library</strong>
        <span>Your uploaded spreadsheets are private to your account.</span>
        <button className="primary-button" type="button" onClick={onSignIn}>
          Sign in
        </button>
      </div>
    )
  }

  return (
    <section className="workbook-library" aria-labelledby="library-title">
      <div className="library-heading">
        <div>
          <h2 id="library-title">Your workbooks</h2>
          <p>View workbook details or run formula and anomaly analysis.</p>
        </div>
        <span>{workbooks.length} {workbooks.length === 1 ? 'workbook' : 'workbooks'}</span>
      </div>

      {loading ? (
        <div className="panel library-empty" role="status">
          <LoaderCircle size={23} />
          <span>Loading your workbooks...</span>
        </div>
      ) : note === 'Unable to load workbooks' ? (
        <div className="panel library-empty" role="alert">
          <strong>Unable to load your workbooks</strong>
          <span>Please check your connection and try again.</span>
          <button className="primary-button" type="button" onClick={onRetry}>
            Retry
          </button>
        </div>
      ) : workbooks.length === 0 ? (
        <div className="panel library-empty">
          <div className="empty-icon"><Files size={24} /></div>
          <strong>Your library is empty</strong>
          <span>Upload an .xlsx workbook to see it here.</span>
        </div>
      ) : (
        <div className="panel workbook-table-panel">
          <div className="workbook-table-wrap">
            <table className="workbook-table">
              <thead>
                <tr>
                  <th scope="col">Workbook</th>
                  <th scope="col">Upload date</th>
                  <th scope="col">File size</th>
                  <th scope="col">Worksheets</th>
                  <th scope="col">Formulas</th>
                  <th scope="col">Actions</th>
                </tr>
              </thead>
              <tbody>
                {workbooks.map((workbook) => (
                  <tr key={workbook.id}>
                    <td className="workbook-name">
                      <FileSpreadsheet size={18} />
                      <span>{workbook.name}</span>
                    </td>
                    <td>{formatUploadDate(workbook.uploaded_at)}</td>
                    <td>{formatFileSize(workbook.file_size)}</td>
                    <td>{workbook.worksheets?.length ?? 0}</td>
                    <td>{getFormulaCount(workbook).toLocaleString()}</td>
                    <td>
                      <div className="workbook-actions">
                        <button
                          className="table-action"
                          type="button"
                          onClick={() => onView(workbook)}
                        >
                          <Eye size={15} /> View
                        </button>
                        <button
                          className="table-action analyze-action"
                          type="button"
                          onClick={() => onAnalyze(workbook)}
                          disabled={analyzingWorkbookId === workbook.id}
                        >
                          {analyzingWorkbookId === workbook.id
                            ? <LoaderCircle size={15} />
                            : <Zap size={15} />}
                          {analyzingWorkbookId === workbook.id ? 'Analyzing' : 'Analyze'}
                        </button>
                        <button
                          className="table-action delete-action"
                          type="button"
                          aria-label={`Delete ${workbook.name}`}
                          title={analyzingWorkbookId === workbook.id
                            ? 'Wait for the analysis to finish before deleting'
                            : `Delete ${workbook.name}`}
                          onClick={() => onDelete(workbook)}
                          disabled={analyzingWorkbookId === workbook.id}
                        >
                          <Trash2 size={15} /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  )
}

function AnalysisMetric({ label, value }) {
  return (
    <div className="analysis-metric">
      <span>{label}</span>
      <strong>{(value ?? 0).toLocaleString()}</strong>
    </div>
  )
}

function SettingsPage({
  user,
  compactDashboard,
  onCompactDashboardChange,
  onSignIn,
  onSignOut,
}) {
  return (
    <div className="settings-page">
      <section className="panel settings-page-panel">
        <div className="panel-heading">
          <div>
            <h2>Appearance</h2>
            <p>Choose how workspace information is displayed</p>
          </div>
          <Eye size={19} />
        </div>
        <label className="setting-option">
          <span>
            <strong>Compact dashboard cards</strong>
            <small>Reduce the spacing and size of overview statistics.</small>
          </span>
          <input
            type="checkbox"
            checked={compactDashboard}
            onChange={(event) => onCompactDashboardChange(event.target.checked)}
          />
        </label>
        <p className="settings-note">This preference is saved in this browser.</p>
      </section>

      <section className="panel settings-page-panel">
        <div className="panel-heading">
          <div>
            <h2>Account</h2>
            <p>Manage your signed-in workspace account</p>
          </div>
          <ShieldCheck size={19} />
        </div>
        <div className="settings-account-row">
          <div className="avatar settings-account-avatar">
            {user ? user.username.charAt(0).toUpperCase() : 'G'}
          </div>
          <div className="settings-account-copy">
            <strong>{user?.username || 'Guest'}</strong>
            <span>{user ? 'Signed in to your private workspace' : 'Sign in to access your private workspace'}</span>
          </div>
          {user ? (
            <button className="secondary-button" type="button" onClick={onSignOut}>
              Sign out
            </button>
          ) : (
            <button className="primary-button" type="button" onClick={onSignIn}>
              Sign in
            </button>
          )}
        </div>
        <p className="settings-note">
          Your uploaded workbooks and analysis are only visible to your account.
        </p>
      </section>
    </div>
  )
}

function HelpSupportPage({ user, backendStatus, onUpload, onSignIn, onNavigate }) {
  const [search, setSearch] = useState('')
  const normalizedSearch = search.trim().toLowerCase()
  const filteredTopics = helpTopics.filter((topic) =>
    `${topic.category} ${topic.question} ${topic.answer}`
      .toLowerCase()
      .includes(normalizedSearch)
  )
  const categories = [...new Set(filteredTopics.map((topic) => topic.category))]
  const backendIsConnected = backendStatus === 'Connected'
  const backendUnavailable = backendStatus === 'Connection failed'
  const serviceStatusClass = backendIsConnected
    ? 'online'
    : backendUnavailable
      ? 'offline'
      : 'checking'

  return (
    <div className="help-page">
      <section className="panel help-start-panel">
        <div className="panel-heading">
          <div>
            <h2>Get started</h2>
            <p>Upload a workbook or jump straight to a workspace tool.</p>
          </div>
          <CircleHelp size={19} />
        </div>
        <div className="help-service-status">
          <span className={`help-status-dot ${serviceStatusClass}`} />
          <span>Analysis service: {backendStatus}</span>
        </div>
        <div className="help-action-grid">
          <button
            className="help-action-card"
            type="button"
            onClick={user ? onUpload : onSignIn}
          >
            <Upload size={18} />
            <span>
              <strong>{user ? 'Upload workbook' : 'Sign in to upload'}</strong>
              <small>Use a valid .xlsx file up to 10 MB.</small>
            </span>
            <ArrowUpRight size={16} />
          </button>
          <button
            className="help-action-card"
            type="button"
            onClick={() => onNavigate('Workbooks')}
          >
            <Files size={18} />
            <span>
              <strong>Browse workbooks</strong>
              <small>View worksheets and run an analysis.</small>
            </span>
            <ArrowUpRight size={16} />
          </button>
          <button
            className="help-action-card"
            type="button"
            onClick={() => onNavigate('Formula Analysis')}
          >
            <BarChart3 size={18} />
            <span>
              <strong>Explore analysis</strong>
              <small>Review formula patterns and findings.</small>
            </span>
            <ArrowUpRight size={16} />
          </button>
        </div>
      </section>

      <section className="panel help-faq-panel">
        <div className="panel-heading">
          <div>
            <h2>Guides & troubleshooting</h2>
            <p>Search common questions and expand an answer for details.</p>
          </div>
          <Search size={19} />
        </div>
        <label className="help-search">
          <span className="visually-hidden">Search help topics</span>
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            placeholder="Search upload, formulas, errors..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
        <p className="help-result-count" aria-live="polite">
          {filteredTopics.length} {filteredTopics.length === 1 ? 'answer' : 'answers'}
        </p>
        {categories.length ? (
          categories.map((category) => (
            <section className="help-category" key={category}>
              <h3>{category}</h3>
              {filteredTopics
                .filter((topic) => topic.category === category)
                .map((topic) => (
                  <details className="help-topic" key={topic.question}>
                    <summary>{topic.question}</summary>
                    <p>{topic.answer}</p>
                  </details>
                ))}
            </section>
          ))
        ) : (
          <div className="help-no-results">
            <strong>No matching help topics</strong>
            <span>Try a different search, such as “upload”, “formula”, or “analysis”.</span>
          </div>
        )}
        {backendUnavailable && (
          <div className="help-troubleshooting-note" role="status">
            <strong>The analysis service is not connected.</strong>
            <span>
              Check that the backend is running, then return to Overview to retry the totals.
            </span>
            <button
              className="secondary-button"
              type="button"
              onClick={() => onNavigate('Overview')}
            >
              Open Overview
            </button>
          </div>
        )}
      </section>
    </div>
  )
}

function Capability({ icon: Icon, title, description }) {
  return (
    <div className="capability">
      <div className="capability-icon"><Icon size={18} /></div>
      <div><strong>{title}</strong><span>{description}</span></div>
      <ArrowDownRight size={16} />
    </div>
  )
}

function formatUploadDate(value) {
  if (!value) return '—'

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

function formatFileSize(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

function formatCount(value) {
  const count = Number(value)
  return Number.isFinite(count) && count >= 0 ? count.toLocaleString() : '—'
}

function formatStatus(status) {
  if (!status) return '—'
  return status.charAt(0).toUpperCase() + status.slice(1)
}

function getFormulaCount(workbook) {
  return workbook.worksheets?.reduce(
    (total, worksheet) => total + (Number(worksheet.formula_count) || 0),
    0
  ) ?? 0
}

function Modal({ title, onClose, children }) {
  return (
    <div className="auth-backdrop">
      <section
        className="auth-dialog feature-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <button
          className="auth-close"
          type="button"
          aria-label="Close dialog"
          onClick={onClose}
        >
          ×
        </button>
        <p className="eyebrow">ZELQORA WORKSPACE</p>
        <h2>{title}</h2>
        {children}
      </section>
    </div>
  )
}

export default App
