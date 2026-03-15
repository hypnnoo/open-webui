<script lang="ts">
	import { onMount, onDestroy } from 'svelte';
	import { showSidebar } from '$lib/stores';
	import {
		getDashboard,
		getJob,
		launchFactory,
		cancelJob,
		type DashboardResponse,
		type Job,
		type ServiceStatus
	} from '$lib/apis/aios';

	let dashboard: DashboardResponse | null = null;
	let selectedJobId: string | null = null;
	let liveJob: Job | null = null;
	let launching: string | null = null;
	let cancelling: string | null = null;
	let error: string | null = null;
	let lastUpdated: Date | null = null;

	let dashboardInterval: ReturnType<typeof setInterval>;
	let liveJobInterval: ReturnType<typeof setInterval>;

	const FACTORIES = [
		{ key: 'roblox', label: 'Roblox Game', icon: '🎮', service: 'roblox' },
		{ key: 'clip', label: 'YouTube Short', icon: '🎬', service: 'clip' },
		{ key: 'automation', label: 'Automation', icon: '⚙️', service: 'automation' }
	];

	const TERMINAL_STATUSES = new Set(['success', 'failed', 'failed_to_start', 'cancelled']);

	// ── Dashboard polling ─────────────────────────────────────────────────────

	async function refresh() {
		try {
			dashboard = await getDashboard();
			lastUpdated = new Date();
			error = null;
			// Keep liveJob in sync with latest snapshot if it's in a terminal state
			if (liveJob && TERMINAL_STATUSES.has(liveJob.status)) {
				stopLivePolling();
			}
		} catch {
			error = 'Gateway unreachable — is AI_OS running? (python start.py)';
		}
	}

	// ── Job detail live polling ───────────────────────────────────────────────

	async function pollLiveJob() {
		if (!selectedJobId) return;
		try {
			liveJob = await getJob(selectedJobId);
			// Stop polling once the job reaches a terminal state
			if (TERMINAL_STATUSES.has(liveJob.status)) {
				stopLivePolling();
				await refresh(); // pull fresh dashboard so table badge updates
			}
		} catch {
			// job may have disappeared — silently ignore
		}
	}

	function startLivePolling(jobId: string) {
		stopLivePolling();
		selectedJobId = jobId;
		liveJob = null;
		pollLiveJob(); // immediate first fetch
		liveJobInterval = setInterval(pollLiveJob, 2000);
	}

	function stopLivePolling() {
		clearInterval(liveJobInterval);
	}

	function selectJob(job: Job) {
		if (selectedJobId === job.job_id) {
			// Deselect
			selectedJobId = null;
			liveJob = null;
			stopLivePolling();
		} else {
			startLivePolling(job.job_id);
		}
	}

	// ── Factory launch ────────────────────────────────────────────────────────

	async function launch(factory: string) {
		launching = factory;
		try {
			const job = await launchFactory(factory);
			await refresh();
			// Auto-expand the new job
			startLivePolling(job.job_id);
		} catch {
			error = `Failed to launch ${factory}`;
		} finally {
			launching = null;
		}
	}

	// ── Job cancel ────────────────────────────────────────────────────────────

	async function cancel(jobId: string) {
		cancelling = jobId;
		try {
			await cancelJob(jobId);
			await pollLiveJob();
			await refresh();
		} catch (e: unknown) {
			error = e instanceof Error ? e.message : 'Cancel failed';
		} finally {
			cancelling = null;
		}
	}

	// ── Helpers ───────────────────────────────────────────────────────────────

	function statusDot(status: ServiceStatus['status']) {
		return status === 'up' ? 'bg-green-400' : status === 'down' ? 'bg-red-500' : 'bg-yellow-400';
	}

	function statusColor(status: ServiceStatus['status']) {
		return status === 'up' ? 'text-green-400' : status === 'down' ? 'text-red-400' : 'text-yellow-400';
	}

	function jobBadge(status: Job['status']) {
		const map: Record<string, string> = {
			success:        'bg-green-500/20 text-green-400',
			running:        'bg-blue-500/20 text-blue-400 animate-pulse',
			created:        'bg-gray-500/20 text-gray-400',
			failed:         'bg-red-500/20 text-red-400',
			failed_to_start:'bg-red-500/20 text-red-400',
			cancelled:      'bg-yellow-500/20 text-yellow-400'
		};
		return map[status] ?? 'bg-gray-500/20 text-gray-400';
	}

	function relativeTime(iso: string) {
		const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
		if (diff < 60) return `${diff}s ago`;
		if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
		if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
		return `${Math.floor(diff / 86400)}d ago`;
	}

	// ── Lifecycle ─────────────────────────────────────────────────────────────

	onMount(() => {
		refresh();
		dashboardInterval = setInterval(refresh, 5000);
	});

	onDestroy(() => {
		clearInterval(dashboardInterval);
		stopLivePolling();
	});
</script>

<div
	class="flex flex-col h-screen overflow-y-auto bg-gray-950 text-gray-100 px-6 py-6 transition-all duration-200
		{$showSidebar ? 'md:max-w-[calc(100%-var(--sidebar-width))]' : ''} w-full"
>
	<!-- Header -->
	<div class="flex items-center justify-between mb-6">
		<div>
			<h1 class="text-2xl font-semibold tracking-tight">AI_OS Control Center</h1>
			<p class="text-sm text-gray-500 mt-0.5">
				{#if lastUpdated}
					Updated {relativeTime(lastUpdated.toISOString())} · auto-refreshes every 5s
				{:else}
					Connecting to gateway...
				{/if}
			</p>
		</div>
		<button
			on:click={refresh}
			class="text-xs px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-300 transition"
		>
			Refresh
		</button>
	</div>

	<!-- Error banner -->
	{#if error}
		<div class="mb-4 px-4 py-3 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-sm flex items-center justify-between">
			<span>{error}</span>
			<button on:click={() => (error = null)} class="ml-4 text-red-400/60 hover:text-red-400">✕</button>
		</div>
	{/if}

	<!-- Service Health -->
	<section class="mb-6">
		<h2 class="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Services</h2>
		<div class="grid grid-cols-2 md:grid-cols-4 gap-3">
			{#if dashboard}
				{#each Object.entries(dashboard.services) as [name, svc]}
					<div class="bg-gray-900 rounded-xl px-4 py-3 border border-gray-800">
						<div class="flex items-center gap-2 mb-1">
							<span class="w-2 h-2 rounded-full {statusDot(svc.status)}"></span>
							<span class="text-sm font-medium capitalize">{name}</span>
						</div>
						<div class="text-xs {statusColor(svc.status)} font-mono">{svc.status}</div>
						<div class="text-xs text-gray-600 mt-0.5">:{dashboard.ports[name] ?? '—'}</div>
					</div>
				{/each}
			{:else}
				{#each Array(4) as _}
					<div class="bg-gray-900 rounded-xl px-4 py-3 border border-gray-800 animate-pulse h-16"></div>
				{/each}
			{/if}
		</div>
	</section>

	<!-- Launch Factories -->
	<section class="mb-6">
		<h2 class="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">Launch Factory</h2>
		<div class="flex flex-wrap gap-3">
			{#each FACTORIES as factory}
				{@const svcStatus = dashboard?.services[factory.service]?.status}
				<button
					on:click={() => launch(factory.key)}
					disabled={launching === factory.key || svcStatus === 'down'}
					class="flex items-center gap-2 px-4 py-2.5 rounded-lg bg-gray-800 hover:bg-gray-700
						disabled:opacity-40 disabled:cursor-not-allowed transition text-sm font-medium
						border border-gray-700 hover:border-gray-500"
				>
					<span>{factory.icon}</span>
					{#if launching === factory.key}
						<span class="text-blue-400">Launching...</span>
					{:else}
						<span>Run {factory.label}</span>
					{/if}
				</button>
			{/each}
		</div>
	</section>

	<!-- Jobs -->
	<section class="flex-1 min-h-0">
		<div class="flex items-center justify-between mb-3">
			<h2 class="text-xs font-semibold text-gray-500 uppercase tracking-wider">Recent Jobs</h2>
			{#if dashboard}
				<span class="text-xs text-gray-600">{dashboard.recent_jobs.length} jobs</span>
			{/if}
		</div>

		{#if dashboard && dashboard.recent_jobs.length > 0}
			<div class="rounded-xl border border-gray-800 overflow-hidden">
				<table class="w-full text-sm">
					<thead>
						<tr class="border-b border-gray-800 bg-gray-900/50">
							<th class="text-left px-4 py-2.5 text-xs text-gray-500 font-medium">Service</th>
							<th class="text-left px-4 py-2.5 text-xs text-gray-500 font-medium">Action</th>
							<th class="text-left px-4 py-2.5 text-xs text-gray-500 font-medium">Status</th>
							<th class="text-left px-4 py-2.5 text-xs text-gray-500 font-medium">Started</th>
							<th class="text-left px-4 py-2.5 text-xs text-gray-500 font-medium">PID</th>
							<th class="px-4 py-2.5"></th>
						</tr>
					</thead>
					<tbody>
						{#each dashboard.recent_jobs as job}
							{@const isSelected = selectedJobId === job.job_id}
							{@const displayJob = isSelected && liveJob ? liveJob : job}
							<tr
								class="border-b border-gray-800/50 hover:bg-gray-800/40 cursor-pointer transition
									{isSelected ? 'bg-gray-800/30' : ''}"
								on:click={() => selectJob(job)}
							>
								<td class="px-4 py-2.5 text-gray-300 font-mono text-xs">{displayJob.service}</td>
								<td class="px-4 py-2.5 text-gray-400 text-xs">{displayJob.action}</td>
								<td class="px-4 py-2.5">
									<span class="px-2 py-0.5 rounded-md text-xs font-medium {jobBadge(displayJob.status)}">
										{displayJob.status}
									</span>
								</td>
								<td class="px-4 py-2.5 text-gray-500 text-xs">{relativeTime(displayJob.created_at)}</td>
								<td class="px-4 py-2.5 text-gray-600 font-mono text-xs">{displayJob.pid ?? '—'}</td>
								<td class="px-4 py-2.5 text-right">
									{#if displayJob.status === 'running'}
										<button
											on:click|stopPropagation={() => cancel(displayJob.job_id)}
											disabled={cancelling === displayJob.job_id}
											class="text-xs px-2 py-1 rounded bg-red-500/10 hover:bg-red-500/20
												text-red-400 border border-red-500/20 transition
												disabled:opacity-40 disabled:cursor-not-allowed"
										>
											{cancelling === displayJob.job_id ? 'Stopping...' : 'Cancel'}
										</button>
									{/if}
								</td>
							</tr>

							<!-- Expanded job detail -->
							{#if isSelected}
								<tr class="bg-gray-900/60 border-b border-gray-800/50">
									<td colspan="6" class="px-4 py-4">
										<div class="space-y-3">
											<!-- Job ID + live indicator -->
											<div class="flex items-center justify-between">
												<span class="text-xs text-gray-600 font-mono">{displayJob.job_id}</span>
												{#if displayJob.status === 'running'}
													<span class="flex items-center gap-1.5 text-xs text-blue-400">
														<span class="w-1.5 h-1.5 rounded-full bg-blue-400 animate-pulse"></span>
														live · polling every 2s
													</span>
												{/if}
											</div>

											<!-- stdout -->
											{#if displayJob.stdout}
												<div>
													<div class="text-xs text-gray-500 mb-1">stdout</div>
													<pre class="text-xs bg-gray-950 rounded-lg p-3 text-green-300 overflow-x-auto max-h-64 overflow-y-auto whitespace-pre-wrap">{displayJob.stdout}</pre>
												</div>
											{/if}

											<!-- stderr -->
											{#if displayJob.stderr}
												<div>
													<div class="text-xs text-gray-500 mb-1">stderr</div>
													<pre class="text-xs bg-gray-950 rounded-lg p-3 text-red-300 overflow-x-auto max-h-64 overflow-y-auto whitespace-pre-wrap">{displayJob.stderr}</pre>
												</div>
											{/if}

											{#if !displayJob.stdout && !displayJob.stderr}
												<div class="text-xs text-gray-600 italic">
													{displayJob.status === 'running' ? 'Waiting for output...' : 'No output captured.'}
												</div>
											{/if}
										</div>
									</td>
								</tr>
							{/if}
						{/each}
					</tbody>
				</table>
			</div>
		{:else if dashboard}
			<div class="rounded-xl border border-gray-800 px-6 py-12 text-center text-gray-600 text-sm">
				No jobs yet. Launch a factory to get started.
			</div>
		{:else}
			<div class="rounded-xl border border-gray-800 px-6 py-12 text-center text-gray-600 text-sm animate-pulse">
				Loading...
			</div>
		{/if}
	</section>
</div>
