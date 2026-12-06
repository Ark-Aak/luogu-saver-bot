import assert from 'node:assert/strict';
import test from 'node:test';
import {
    extractDisplayName,
    formatGroupLeaveNotice,
    isGroupDecreaseEvent
} from '@/utils/group-leave-notice';

test('isGroupDecreaseEvent validates leave, kick, and kick_me events and rejects malformed payloads', () => {
    assert.equal(
        isGroupDecreaseEvent({ sub_type: 'leave', group_id: 10001, user_id: 20002, operator_id: 20002 }),
        true
    );
    assert.equal(
        isGroupDecreaseEvent({ sub_type: 'kick', group_id: 10001, user_id: 20002, operator_id: 30003 }),
        true
    );
    assert.equal(
        isGroupDecreaseEvent({ sub_type: 'kick_me', group_id: 10001, user_id: 99999, operator_id: 30003 }),
        true
    );
    assert.equal(
        isGroupDecreaseEvent({ sub_type: 'kick', group_id: 10001, user_id: 20002, operator_id: 0 }),
        true
    );

    assert.equal(isGroupDecreaseEvent(null), false);
    assert.equal(
        isGroupDecreaseEvent({ sub_type: 'approve', group_id: 10001, user_id: 20002, operator_id: 30003 }),
        false
    );
    assert.equal(
        isGroupDecreaseEvent({ sub_type: 'leave', group_id: 0, user_id: 20002, operator_id: 20002 }),
        false
    );
    assert.equal(
        isGroupDecreaseEvent({ sub_type: 'leave', group_id: 10001, user_id: -1, operator_id: 20002 }),
        false
    );
    assert.equal(
        isGroupDecreaseEvent({ sub_type: 'kick', group_id: 10001, user_id: 20002, operator_id: -1 }),
        false
    );
});

test('extractDisplayName prefers group card over nickname and ignores blanks', () => {
    assert.equal(extractDisplayName({ card: '群名片', nickname: '昵称' }), '群名片');
    assert.equal(extractDisplayName({ card: '   ', nickname: '昵称' }), '昵称');
    assert.equal(extractDisplayName({ nickname: '  小王  ' }), '小王');
    assert.equal(extractDisplayName({ card: '', nickname: '' }), null);
    assert.equal(extractDisplayName(null), null);
});

test('formatGroupLeaveNotice formats leave, kick, and kick_me variants', () => {
    assert.equal(
        formatGroupLeaveNotice({ sub_type: 'leave', group_id: 10001, user_id: 20002, operator_id: 20002 }, '张三'),
        '成员 张三（20002） 退出了群聊。'
    );
    assert.equal(
        formatGroupLeaveNotice({ sub_type: 'leave', group_id: 10001, user_id: 20002, operator_id: 20002 }),
        '成员 20002 退出了群聊。'
    );
    assert.equal(
        formatGroupLeaveNotice(
            { sub_type: 'kick', group_id: 10001, user_id: 20002, operator_id: 30003 },
            '张三',
            '管理员'
        ),
        '成员 张三（20002） 被 管理员（30003） 移出了群聊。'
    );
    assert.equal(
        formatGroupLeaveNotice({ sub_type: 'kick', group_id: 10001, user_id: 20002, operator_id: 0 }, '张三'),
        '成员 张三（20002） 已被移出群聊。'
    );
    assert.equal(
        formatGroupLeaveNotice({ sub_type: 'kick', group_id: 10001, user_id: 20002, operator_id: 20002 }),
        '成员 20002 已被移出群聊。'
    );
    assert.equal(
        formatGroupLeaveNotice({ sub_type: 'kick_me', group_id: 10001, user_id: 99999, operator_id: 30003 }),
        null
    );
});
