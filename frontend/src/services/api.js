const API_BASE_URL = '/api'

function getCookie(name) {
  const cookies = document.cookie.split(';')

  for (const cookie of cookies) {
    const [key, ...value] = cookie.trim().split('=')

    if (key === name) {
      return decodeURIComponent(value.join('='))
    }
  }

  return null
}

async function getCsrfToken() {
  await fetch(`${API_BASE_URL}/csrf/`, {
    method: 'GET',
    credentials: 'include',
  })

  return getCookie('csrftoken')
}

export async function apiRequest(endpoint, options = {}) {
  const method = (options.method || 'GET').toUpperCase()
  const headers = { ...options.headers }

  if (!['GET', 'HEAD', 'OPTIONS', 'TRACE'].includes(method)) {
    const csrfToken = await getCsrfToken()

    if (csrfToken) {
      headers['X-CSRFToken'] = csrfToken
    }
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
  ...options,
  method,
  credentials: 'include',
  headers: {
    Accept: 'application/json',
    ...headers,
  },
  })

  const contentType = response.headers.get('content-type')

  const data = contentType?.includes('application/json')
    ? await response.json()
    : await response.text()

  if (!response.ok) {
    const error = new Error(
      data && typeof data === 'object'
        ? data.detail || data.error || JSON.stringify(data)
        : data || `Request failed: ${response.status}`
    )
    error.status = response.status
    throw error
  }

  return data
}

export const getBackendHealth = () => apiRequest('/health/')
export const getCurrentSession = () => apiRequest('/auth/session/')
export const signIn = (credentials) => apiRequest('/auth/login/', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(credentials),
})
export const registerAccount = (credentials) => apiRequest('/auth/register/', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(credentials),
})
export const signOut = () => apiRequest('/auth/logout/', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({}),
})
export const getWorkbooks = () => apiRequest('/workbooks/')
export const completeWorkbookAnalysis = (id) => apiRequest(
  `/workbooks/${id}/analysis-completed/`,
  { method: 'POST' }
)
export const uploadWorkbook = (file) => {
  const formData = new FormData()
  formData.append('name', file.name)
  formData.append('file', file)

  return apiRequest('/workbooks/upload/', {
    method: 'POST',
    body: formData,
  })
}
export const getWorkbook = (id) => apiRequest(`/workbooks/${id}/`)
export const deleteWorkbook = (id) => apiRequest(`/workbooks/${id}/`, {
  method: 'DELETE',
})
export const extractWorkbookFormulas = (id) => apiRequest(`/formulas/${id}/extract/`, {
  method: 'POST',
})
export const getWorkbookFormulas = (id) => apiRequest(`/formulas/${id}/`)
export const extractWorkbookDependencies = (id) => apiRequest(`/dependencies/${id}/extract/`, {
  method: 'POST',
})
export const getWorkbookDependencies = (id) => apiRequest(`/dependencies/${id}/`)
export const getWorkbookDependencyGraph = (id) => apiRequest(`/dependencies/${id}/graph/`)
export const getCircularDependencies = (id) => apiRequest(`/dependencies/${id}/circular/`)
export const getDependencyPath = (id, cell) => apiRequest(
  `/dependencies/${id}/path/?cell=${encodeURIComponent(cell)}`
)
export const getDependencyImpact = (id, cell) => apiRequest(
  `/dependencies/${id}/impact/?cell=${encodeURIComponent(cell)}`
)
export const getFormulaPatterns = (id) => apiRequest(`/anomalies/${id}/patterns/`)
export const getHardcodedValues = (id) => apiRequest(`/anomalies/${id}/hardcoded/`)
export const getMissingFormulas = (id) => apiRequest(`/anomalies/${id}/missing/`)
export const getInconsistentFormulas = (id) => apiRequest(`/anomalies/${id}/inconsistent/`)
export const getBrokenReferences = (id) => apiRequest(`/anomalies/${id}/broken-references/`)
export const getWorkbookDataQuality = (
  id,
  { duplicateColumns = [], outlierMethod = 'iqr', missingThreshold = 50 } = {}
) => {
  const params = new URLSearchParams({
    outlier_method: outlierMethod,
    missing_threshold: String(missingThreshold),
  })
  duplicateColumns.forEach((column) => {
    params.append('duplicate_columns', column)
  })

  return apiRequest(`/anomalies/${id}/data-quality/?${params.toString()}`)
}