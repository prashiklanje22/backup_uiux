import axios, { AxiosInstance, InternalAxiosRequestConfig, AxiosError } from 'axios'

const BASE_PATH = (import.meta.env.VITE_BASE_PATH ?? '').replace(/\/$/, '')

const client: AxiosInstance = axios.create({
  baseURL: import.meta.env.VITE_API_BASE || '/api',
  timeout: 30000,
  headers: { 'Content-Type': 'application/json' },
})

// Attach token to every request
client.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem('access_token')
  if (token) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

// Handle 401 — redirect to login (respects sub-path base).
// Skip redirect when the failing request IS the login endpoint (wrong credentials).
client.interceptors.response.use(
  (res) => res,
  (err: AxiosError) => {
    const isLoginEndpoint = err.config?.url?.includes('/auth/login')
    if (err.response?.status === 401 && !isLoginEndpoint) {
      localStorage.removeItem('access_token')
      localStorage.removeItem('user')
      window.location.href = `${BASE_PATH}/login`
    }
    return Promise.reject(err)
  }
)

export default client
