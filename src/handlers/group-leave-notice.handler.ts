import { NapLink } from '@naplink/naplink';
import { config } from '@/config';
import { registerEventHandler } from '@/handlers/registry';
import { sendGroupMessage } from '@/utils/client';
import {
    extractDisplayName,
    formatGroupLeaveNotice,
    isGroupDecreaseEvent
} from '@/utils/group-leave-notice';
import { isGroupEnabled } from '@/utils/group-policy';
import { logger } from '@/utils/logger';

function isLeaveNoticeActive(groupId: number): boolean {
    return config.group.leaveNoticeEnabled && isGroupEnabled(groupId, config.group.enabledGroupIds);
}

async function resolveStrangerName(client: NapLink, userId: number): Promise<string | null> {
    try {
        return extractDisplayName(await client.getStrangerInfo(userId));
    } catch (error) {
        logger.warn(`Failed to query user info for group leave notice user ${userId}.`, error);
        return null;
    }
}

async function resolveOperatorName(client: NapLink, groupId: number, operatorId: number): Promise<string | null> {
    try {
        const memberName = extractDisplayName(await client.getGroupMemberInfo(groupId, operatorId));
        if (memberName) return memberName;
    } catch (error) {
        logger.warn(`Failed to query group member info for operator ${operatorId} in group ${groupId}.`, error);
    }
    return resolveStrangerName(client, operatorId);
}

export function setupGroupLeaveNoticeHandler(): void {
    registerEventHandler({
        name: 'group-leave-notice-handler',
        order: 100,
        moduleName: 'group-leave-notice',
        events: ['notice.group_decrease'],
        handler: async (client: NapLink, event: unknown) => {
            if (!isGroupDecreaseEvent(event)) return;
            if (event.sub_type === 'kick_me') {
                logger.warn(`Bot was removed from group ${event.group_id} by ${event.operator_id}.`);
                return;
            }
            if (!isLeaveNoticeActive(event.group_id)) return;

            const shouldResolveOperator =
                event.sub_type === 'kick' && event.operator_id > 0 && event.operator_id !== event.user_id;

            const [userDisplayName, operatorDisplayName] = await Promise.all([
                resolveStrangerName(client, event.user_id),
                shouldResolveOperator ? resolveOperatorName(client, event.group_id, event.operator_id) : Promise.resolve(null)
            ]);

            if (!isLeaveNoticeActive(event.group_id)) return;

            const message = formatGroupLeaveNotice(event, userDisplayName, operatorDisplayName);
            if (!message) return;

            await sendGroupMessage(client, event.group_id, message, true);
        }
    });
}
