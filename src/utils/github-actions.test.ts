import assert from 'node:assert/strict';
import test from 'node:test';
import {
    formatWorkflowRunMessage,
    matchesWorkflowRunKeywords,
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

test('matchesWorkflowRunKeywords performs case-insensitive keyword filtering across workflow fields', () => {
    const deployRun = parseWorkflowRunPayload(baseRawPayload);
    assert.ok(deployRun);
    assert.equal(matchesWorkflowRunKeywords(deployRun, ['Deploy']), true);
    assert.equal(matchesWorkflowRunKeywords(deployRun, ['  deploy  ']), true);

    const ciRun = parseWorkflowRunPayload({
        ...baseRawPayload,
        workflow: { name: 'CI', path: '.github/workflows/ci.yml' },
        workflow_run: {
            ...baseRawPayload.workflow_run,
            name: 'CI',
            display_title: 'fix: unit tests',
            path: '.github/workflows/ci.yml'
        }
    });
    assert.ok(ciRun);
    assert.equal(matchesWorkflowRunKeywords(ciRun, ['Deploy']), false);
    assert.equal(matchesWorkflowRunKeywords(ciRun, ['ci', 'Lint']), true);

    const displayTitleMatch = parseWorkflowRunPayload({
        ...baseRawPayload,
        workflow: { name: 'Release Pipeline', path: '.github/workflows/release.yml' },
        workflow_run: {
            ...baseRawPayload.workflow_run,
            name: 'Release Pipeline',
            display_title: 'Manual deploy to prod',
            path: '.github/workflows/release.yml'
        }
    });
    assert.ok(displayTitleMatch);
    assert.equal(matchesWorkflowRunKeywords(displayTitleMatch, ['Deploy']), true);

    const pathOnlyMatch = parseWorkflowRunPayload({
        ...baseRawPayload,
        workflow: undefined,
        workflow_run: {
            ...baseRawPayload.workflow_run,
            name: 'Pipeline',
            display_title: 'run pipeline',
            path: '.github/workflows/deploy-web.yml'
        }
    });
    assert.ok(pathOnlyMatch);
    assert.equal(matchesWorkflowRunKeywords(pathOnlyMatch, ['Deploy']), true);

    assert.equal(matchesWorkflowRunKeywords(deployRun, []), false);
    assert.equal(matchesWorkflowRunKeywords(deployRun, ['   ', '']), false);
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
