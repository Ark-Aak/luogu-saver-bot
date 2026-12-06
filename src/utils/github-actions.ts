import { GitHubRepository, GitHubUser, GitHubWorkflow, GitHubWorkflowRunPayload } from '@/types/github';

function isRecord(value: unknown): value is Record<string, unknown> {
    return !!value && typeof value === 'object';
}

function getString(record: Record<string, unknown>, key: string, fallback = ''): string {
    const value = record[key];
    return typeof value === 'string' ? value : fallback;
}

function getNumber(record: Record<string, unknown>, key: string, fallback = 0): number {
    const value = record[key];
    return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function parseRepository(value: unknown): GitHubRepository | null {
    if (!isRecord(value)) return null;
    const fullName = getString(value, 'full_name');
    const htmlUrl = getString(value, 'html_url');
    return fullName && htmlUrl ? { fullName, htmlUrl } : null;
}

function parseUser(value: unknown): GitHubUser | null {
    if (!isRecord(value)) return null;
    const login = getString(value, 'login');
    const htmlUrl = getString(value, 'html_url');
    return login ? { login, htmlUrl } : null;
}

function parseWorkflow(value: unknown): GitHubWorkflow | undefined {
    if (!isRecord(value)) return undefined;
    const name = getString(value, 'name');
    const path = getString(value, 'path');
    return name || path ? { name, path } : undefined;
}

export function parseWorkflowRunPayload(payload: unknown): GitHubWorkflowRunPayload | null {
    if (!isRecord(payload)) return null;
    const action = getString(payload, 'action');
    const repository = parseRepository(payload.repository);
    const sender = parseUser(payload.sender);
    const rawRun = payload.workflow_run;
    if (!action || !repository || !sender || !isRecord(rawRun)) return null;

    const id = getNumber(rawRun, 'id');
    const name = getString(rawRun, 'name');
    const htmlUrl = getString(rawRun, 'html_url');
    if (id <= 0 || !name || !htmlUrl) return null;

    const runAttempt = getNumber(rawRun, 'run_attempt', 1);
    return {
        action,
        repository,
        workflowRun: {
            id,
            name,
            displayTitle: getString(rawRun, 'display_title'),
            path: getString(rawRun, 'path'),
            headBranch: getString(rawRun, 'head_branch'),
            event: getString(rawRun, 'event'),
            status: getString(rawRun, 'status'),
            conclusion: getString(rawRun, 'conclusion'),
            runNumber: getNumber(rawRun, 'run_number'),
            runAttempt: runAttempt > 0 ? runAttempt : 1,
            htmlUrl,
            actor: parseUser(rawRun.triggering_actor) ?? parseUser(rawRun.actor)
        },
        workflow: parseWorkflow(payload.workflow),
        sender
    };
}

function normalizeWorkflowPath(value: string): string {
    return value.trim().replace(/^\/+/, '').toLowerCase();
}

export function matchesWorkflowRunPaths(payload: GitHubWorkflowRunPayload, workflowPaths: readonly string[]): boolean {
    const candidatePaths = [payload.workflowRun.path, payload.workflow?.path ?? '']
        .map(normalizeWorkflowPath)
        .filter(value => value.length > 0);
    if (candidatePaths.length === 0) return false;

    const repoFullName = payload.repository.fullName.trim().toLowerCase();
    for (const rawRule of workflowPaths) {
        const trimmed = rawRule.trim();
        if (!trimmed) continue;

        const separatorIndex = trimmed.indexOf(':');
        if (separatorIndex >= 0) {
            const expectedRepo = trimmed.slice(0, separatorIndex).trim().toLowerCase();
            const expectedPath = normalizeWorkflowPath(trimmed.slice(separatorIndex + 1));
            if (expectedRepo && expectedPath && repoFullName === expectedRepo && candidatePaths.includes(expectedPath)) {
                return true;
            }
            continue;
        }

        const expectedPath = normalizeWorkflowPath(trimmed);
        if (expectedPath && candidatePaths.includes(expectedPath)) {
            return true;
        }
    }

    return false;
}

export function formatWorkflowRunConclusion(conclusion: string, status: string): string {
    const labels: Record<string, string> = {
        success: '成功',
        failure: '失败',
        cancelled: '已取消',
        timed_out: '超时',
        skipped: '已跳过',
        action_required: '需要操作',
        neutral: '中性',
        stale: '已过期',
        startup_failure: '启动失败'
    };
    return labels[conclusion] ?? (conclusion || status || '-');
}

export function formatWorkflowRunMessage(payload: GitHubWorkflowRunPayload): string {
    const { workflowRun, repository, sender } = payload;
    const workflowLine = `工作流: ${workflowRun.name}${workflowRun.runNumber > 0 ? ` (#${workflowRun.runNumber})` : ''}`;
    const displayTitleLine =
        workflowRun.displayTitle && workflowRun.displayTitle !== workflowRun.name
            ? `标题: ${workflowRun.displayTitle}`
            : null;
    const branchLine = workflowRun.headBranch ? `分支: ${workflowRun.headBranch}` : null;
    const eventLine = workflowRun.event ? `触发: ${workflowRun.event}` : null;

    return [
        'GitHub Actions 通知',
        `仓库: ${repository.fullName}`,
        workflowLine,
        displayTitleLine,
        branchLine,
        eventLine,
        `结果: ${formatWorkflowRunConclusion(workflowRun.conclusion, workflowRun.status)}`,
        `操作者: ${workflowRun.actor?.login || sender.login}`,
        `链接: ${workflowRun.htmlUrl}`
    ]
        .filter((line): line is string => line !== null)
        .join('\n');
}
