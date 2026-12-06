import assert from 'node:assert/strict';
import test from 'node:test';
import {
    formatWorkflowRunMessage,
    matchesWorkflowRunPaths,
    parseWorkflowRunPayload
} from '@/utils/github-actions';

const baseRawPayload = {
    action: 'completed',
    repository: {
        full_name: 'owner/repo',
        html_url: 'https://github.com/owner/repo'
    },
    sender: {
        login: 'octocat',
        html_url: 'https://github.com/octocat'
    },
    workflow: {
        name: 'Deploy Production',
        path: '.github/workflows/deploy.yml'
    },
    workflow_run: {
        id: 123456,
        name: 'Deploy Production',
        display_title: 'feat: release v1.2.0',
        path: '.github/workflows/deploy.yml',
        head_branch: 'main',
        event: 'push',
        status: 'completed',
        conclusion: 'success',
        run_number: 42,
        run_attempt: 1,
        html_url: 'https://github.com/owner/repo/actions/runs/123456',
        triggering_actor: {
            login: 'deployer',
            html_url: 'https://github.com/deployer'
        }
    }
};

test('parseWorkflowRunPayload validates required fields and extracts workflow metadata', () => {
    const parsed = parseWorkflowRunPayload(baseRawPayload);
    assert.ok(parsed);
    assert.equal(parsed.action, 'completed');
    assert.equal(parsed.repository.fullName, 'owner/repo');
    assert.equal(parsed.workflowRun.id, 123456);
    assert.equal(parsed.workflowRun.name, 'Deploy Production');
    assert.equal(parsed.workflowRun.displayTitle, 'feat: release v1.2.0');
    assert.equal(parsed.workflowRun.runNumber, 42);
    assert.equal(parsed.workflowRun.runAttempt, 1);
    assert.equal(parsed.workflowRun.actor?.login, 'deployer');
    assert.equal(parsed.workflow?.path, '.github/workflows/deploy.yml');

    assert.equal(parseWorkflowRunPayload(null), null);
    assert.equal(parseWorkflowRunPayload({}), null);
    assert.equal(
        parseWorkflowRunPayload({
            ...baseRawPayload,
            workflow_run: { ...baseRawPayload.workflow_run, id: 0 }
        }),
        null
    );
});

test('matchesWorkflowRunPaths performs exact repo-agnostic and repo-scoped workflow path matching', () => {
    const deployRun = parseWorkflowRunPayload(baseRawPayload);
    assert.ok(deployRun);
    assert.equal(matchesWorkflowRunPaths(deployRun, ['.github/workflows/deploy.yml']), true);
    assert.equal(matchesWorkflowRunPaths(deployRun, ['  /.github/workflows/Deploy.yml  ']), true);
    assert.equal(matchesWorkflowRunPaths(deployRun, ['owner/repo:.github/workflows/deploy.yml']), true);
    assert.equal(matchesWorkflowRunPaths(deployRun, ['other/repo:.github/workflows/deploy.yml']), false);

    const luoguSaverDeploy = parseWorkflowRunPayload({
        ...baseRawPayload,
        repository: {
            full_name: 'laikit-dev/luogu-saver',
            html_url: 'https://github.com/laikit-dev/luogu-saver'
        }
    });
    const luoguSaverSyncRos = parseWorkflowRunPayload({
        ...baseRawPayload,
        repository: {
            full_name: 'laikit-dev/luogu-saver',
            html_url: 'https://github.com/laikit-dev/luogu-saver'
        },
        workflow: { name: 'Sync RainYun ROS', path: '.github/workflows/sync-ros.yml' },
        workflow_run: {
            ...baseRawPayload.workflow_run,
            name: 'Sync RainYun ROS',
            display_title: 'sync ros assets',
            path: '.github/workflows/sync-ros.yml'
        }
    });
    const configuredRules = [
        'laikit-dev/luogu-saver:.github/workflows/deploy.yml',
        'laikit-dev/luogu-saver:.github/workflows/sync-ros.yml'
    ];
    assert.ok(luoguSaverDeploy);
    assert.ok(luoguSaverSyncRos);
    assert.equal(matchesWorkflowRunPaths(luoguSaverDeploy, configuredRules), true);
    assert.equal(matchesWorkflowRunPaths(luoguSaverSyncRos, configuredRules), true);

    const falseNameCiRun = parseWorkflowRunPayload({
        ...baseRawPayload,
        repository: {
            full_name: 'laikit-dev/luogu-saver',
            html_url: 'https://github.com/laikit-dev/luogu-saver'
        },
        workflow: { name: 'Deploy Check', path: '.github/workflows/ci-build.yml' },
        workflow_run: {
            ...baseRawPayload.workflow_run,
            name: 'Deploy Check',
            display_title: 'Deploy simulation',
            path: '.github/workflows/ci-build.yml'
        }
    });
    assert.ok(falseNameCiRun);
    assert.equal(matchesWorkflowRunPaths(falseNameCiRun, configuredRules), false);
    assert.equal(matchesWorkflowRunPaths(falseNameCiRun, ['.github/workflows/deploy.yml']), false);

    const workflowFallbackMatch = parseWorkflowRunPayload({
        ...baseRawPayload,
        workflow: { name: 'Sync RainYun ROS', path: '.github/workflows/sync-ros.yml' },
        workflow_run: {
            ...baseRawPayload.workflow_run,
            path: ''
        }
    });
    assert.ok(workflowFallbackMatch);
    assert.equal(matchesWorkflowRunPaths(workflowFallbackMatch, ['owner/repo:.github/workflows/sync-ros.yml']), true);

    assert.equal(matchesWorkflowRunPaths(deployRun, []), false);
    assert.equal(matchesWorkflowRunPaths(deployRun, ['   ', '']), false);
});

test('formatWorkflowRunMessage formats conclusions, optional fields, and avoids duplicate title', () => {
    const successRun = parseWorkflowRunPayload(baseRawPayload);
    assert.ok(successRun);
    assert.equal(
        formatWorkflowRunMessage(successRun),
        [
            'GitHub Actions 通知',
            '仓库: owner/repo',
            '工作流: Deploy Production (#42)',
            '标题: feat: release v1.2.0',
            '分支: main',
            '触发: push',
            '结果: 成功',
            '操作者: deployer',
            '链接: https://github.com/owner/repo/actions/runs/123456'
        ].join('\n')
    );

    const failureRun = parseWorkflowRunPayload({
        ...baseRawPayload,
        workflow_run: {
            ...baseRawPayload.workflow_run,
            display_title: 'Deploy Production',
            head_branch: '',
            event: '',
            conclusion: 'failure',
            run_number: 0,
            triggering_actor: undefined,
            actor: undefined
        }
    });
    assert.ok(failureRun);
    assert.equal(
        formatWorkflowRunMessage(failureRun),
        [
            'GitHub Actions 通知',
            '仓库: owner/repo',
            '工作流: Deploy Production',
            '结果: 失败',
            '操作者: octocat',
            '链接: https://github.com/owner/repo/actions/runs/123456'
        ].join('\n')
    );

    const cancelledRun = parseWorkflowRunPayload({
        ...baseRawPayload,
        workflow_run: {
            ...baseRawPayload.workflow_run,
            conclusion: 'cancelled'
        }
    });
    assert.ok(cancelledRun);
    assert.match(formatWorkflowRunMessage(cancelledRun), /结果: 已取消/);
});
