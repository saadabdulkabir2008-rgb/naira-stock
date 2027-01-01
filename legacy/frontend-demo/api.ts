export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "";

export async function api(path: string, options: RequestInit = {}) {
  const token = localStorage.getItem("naira_token");
  const headers = new Headers(options.headers);
  if (!(options.body instanceof FormData)) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  const response = await fetch(`${API_BASE_URL}${path}`, { ...options, headers });
  const data = await response.json();
  if (!response.ok) throw new Error(data.detail || "Request failed");
  return data;
}
