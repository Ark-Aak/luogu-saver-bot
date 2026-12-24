import { NapLink } from '@naplink/naplink';
import { SpamDetector } from '@/helpers/anti-spam';
import { OneBotV11 } from '@onebots/protocol-onebot-v11/lib';
import { config, onConfigReload } from '@/config';
import { isAdminByData, isSuperUser } from '@/utils/permission';
import { logger } from '@/utils/logger';
import { VANILLA_QQ } from '@/constants/bot-qq';
import { isNeedShrink } from '@/utils/anti-spam';
import { registerMessageHandler } from '@/handlers/registry';
import { isGroupEnabled } from '@/utils/group-policy';

export function setupAntiSpamHandler() {
    const detectors = new Map<number, SpamDetector>();

    onConfigReload(({ changedPaths }) => {
        if (changedPaths.some(configPath => configPath.startsWith('antiSpam.'))) {
            for (const detector of detectors.values()) {
                detector.dispose();
            }
            detectors.clear();
            logger.info('Anti-spam detectors reset after configuration reload.');
            return;
        }
        if (!changedPaths.includes('group.enabledGroupIds')) return;

        for (const [groupId, detector] of detectors) {
            if (isGroupEnabled(groupId, config.group.enabledGroupIds)) continue;
            detector.dispose();
            detectors.delete(groupId);
        }
    });

    registerMessageHandler({
        name: 'anti-spam',
        order: 200,
        moduleName: 'anti-spam',
        group: async (client: NapLink, data: OneBotV11.GroupMessageEvent) => {
            if (!config.antiSpam.enabled) return;
            if (isSuperUser(data.user_id) || (await isAdminByData(client, data))) {
                return;
            }
            if (data.user_id === VANILLA_QQ) {
                return;
            }
            if (config.antiSpam.shrinkMemberMessage && isNeedShrink(data.message)) {
                try {
                    await client.sendGroupForwardMessage(data.group_id, [
                        { type: 'node', data: { id: String(data.message_id) } }
                    ]);
                    await client.deleteMessage(data.message_id);
                } catch {}
                return;
            }
            const spamDetector = detectors.get(data.group_id) || new SpamDetector(config.antiSpam);
            const result = spamDetector.detect(data.user_id, data.raw_message);
            if (result.isSpam) {
                logger.info(
                    `Detected spam from user ${data.user_id} in group ${data.group_id}: ${result.reason}, level ${result.level}`
                );
                try {
                    await client.deleteMessage(data.message_id);
                    const time = Math.min(
                        config.antiSpam.banDurationBase *
                            Math.pow(config.antiSpam.banMultiplier, Math.min(25, (result.level ?? 1) - 1)),
                        60 * 60 * 24 * 30
                    );
                    spamDetector.recordBan(data.user_id, time);
                    await client.setGroupBan(data.group_id, data.user_id, time);
                } catch {}
            }
            /*
        else {
            const now = Date.now();
            const isGoodMorning = data.raw_message === '早安';
            const isGoodNight = data.raw_message === '晚安';
            // 如果在晚上 21:00 之前发送晚安则禁言到次日 7:00，如果在早上 12:00 之后发送早安则禁言到当天 21:00
            if (isGoodMorning || isGoodNight) {
                const nextMorning = new Date();
                nextMorning.setHours(7, 0, 0, 0);
                if (nextMorning.getTime() < now) {
                    nextMorning.setDate(nextMorning.getDate() + 1);
                }
                const nextNight = new Date();
                nextNight.setHours(21, 0, 0, 0);
                if (nextNight.getTime() < now) {
                    nextNight.setDate(nextNight.getDate() + 1);
                }
                const banUntil = isGoodMorning ? nextNight : nextMorning;
                const banDuration = Math.ceil((banUntil.getTime() - now) / 1000);
                if (banDuration > 0) await client.setGroupBan(data.group_id, data.user_id, banDuration);
            }
        }
         */
            detectors.set(data.group_id, spamDetector);
        }
    });
}
