import axios from "axios"

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL || "http://localhost:3000").replace(/\/+$/, "").replace(/\/api$/, "")
const api = axios.create({
  baseURL: `${apiBaseUrl}/api`,
  withCredentials: true,
  headers: { "Content-Type": "application/json" }
})

api.interceptors.response.use(
  response => response,
  error => {
    if (!error.response) {
      error.message = "Unable to connect to the banking service. Check that the backend is running."
    } else if (error.response.status === 401) {
      error.message = error.response.data?.message || "Your session has expired. Please sign in again."
      window.dispatchEvent(new Event("bank-session-expired"))
    } else if (error.response.status === 403) {
      error.message = error.response.data?.message || "You do not have permission to view this page."
    } else {
      error.message = error.response.data?.message || "The request could not be completed."
    }
    return Promise.reject(error)
  }
)

export const getErrorMessage = error => error?.message || "Something went wrong. Please try again."
export default api
