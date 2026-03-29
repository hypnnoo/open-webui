// AI_OS Gateway API client
// Connects directly to the local gateway at :7100 — no auth required.

const GATEWAY_URL = 'http://localhost:7100';

export interface ServiceStatus {
	status: 'up' | 'down' | 'error';
	url: string;
	code?: number;
	detail?: string;
}

export interface HealthResponse {
	status: 'ok' | 'degraded';
	services: Record<string, ServiceStatus>;
}

export interface Job {
	job_id: string;
	service: string;
	action: string;
	command: string[];
	payload: Record<string, unknown>;
	status: 'created' | 'running' | 'success' | 'failed' | 'failed_to_start' | 'cancelled';
	created_at: string;
	updated_at: string;
	pid: number | null;
	returncode: number | null;
	stdout: string | null;
	stderr: string | null;
}

export interface DashboardResponse {
	status: string;
	services: Record<string, ServiceStatus>;
	ports: Record<string, number>;
	recent_jobs: Job[];
	tool_count: number;
}

export interface Tool {
	name: string;
	service: string;
	method: string;
	path: string;
	description: string;
}

async function get<T>(path: string): Promise<T> {
	const res = await fetch(`${GATEWAY_URL}${path}`);
	if (!res.ok) throw new Error(`Gateway error ${res.status}: ${path}`);
	return res.json();
}

async function post<T>(path: string, body: unknown = {}): Promise<T> {
	const res = await fetch(`${GATEWAY_URL}${path}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify(body)
	});
	if (!res.ok) throw new Error(`Gateway error ${res.status}: ${path}`);
	return res.json();
}

export const getDashboard = () => get<DashboardResponse>('/dashboard');
export const getHealth = () => get<HealthResponse>('/health');
export const getJobs = (limit = 50) => get<Job[]>(`/jobs?limit=${limit}`);
export const getJob = (jobId: string) => get<Job>(`/jobs/${jobId}`);
export const getTools = () => get<Tool[]>('/tools');
export const launchFactory = (factory: string, body: unknown = {}) =>
	post<Job>(`/launch/${factory}`, body);
export const cancelJob = (jobId: string) =>
	post<{ status: string; job_id: string }>(`/jobs/${jobId}/cancel`);
