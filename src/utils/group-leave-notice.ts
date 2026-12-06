import { OneBotV11 } from '@onebots/protocol-onebot-v11/lib';

export type GroupDecreaseEvent = Pick<OneBotV11.GroupDecreaseNotice, 'sub_type' | 'group_id' | 'operator_id' | 'user_id'>;

function isPositiveSafeInt(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isNonNegativeSafeInt(value: unknown): value is number {
    return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

export function isGroupDecreaseEvent(event: unknown): event is GroupDecreaseEvent {
    if (typeof event !== 'object' || event === null) return false;
    if (!('sub_type' in event)) return false;
    if (event.sub_type !== 'leave' && event.sub_type !== 'kick' && event.sub_type !== 'kick_me') return false;
    if (!('group_id' in event) || !isPositiveSafeInt(event.group_id)) return false;
    if (!('user_id' in event) || !isPositiveSafeInt(event.user_id)) return false;
    if (!('operator_id' in event) || !isNonNegativeSafeInt(event.operator_id)) return false;
    return true;
}

export function extractDisplayName(profile: unknown): string | null {
    if (typeof profile !== 'object' || profile === null) return null;
    const record = profile as Record<string, unknown>;
    for (const key of ['card', 'nickname']) {
        const value = record[key];
        if (typeof value === 'string') {
            const trimmed = value.trim();
            if (trimmed.length > 0) return trimmed;
        }
    }
    return null;
}

export function formatUserDisplay(userId: number, displayName?: string | null): string {
    return displayName ? `${displayName}（${userId}）` : String(userId);
}

export function formatGroupLeaveNotice(
    event: GroupDecreaseEvent,
    userDisplayName?: string | null,
    operatorDisplayName?: string | null
): string | null {
    if (event.sub_type === 'kick_me') return null;

    const user = formatUserDisplay(event.user_id, userDisplayName);
    if (event.sub_type === 'leave') {
        return `成员 ${user} 退出了群聊。`;
    }

    if (event.operator_id > 0 && event.operator_id !== event.user_id) {
        const operator = formatUserDisplay(event.operator_id, operatorDisplayName);
        return `成员 ${user} 被 ${operator} 移出了群聊。`;
    }

    return `成员 ${user} 已被移出群聊。`;
}
