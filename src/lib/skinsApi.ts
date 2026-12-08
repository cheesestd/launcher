/**
 * Public skin and head renders. The old Millida service answers a license nick
 * with its default skin (`x-skin-source: default`), which is why a Microsoft
 * account showed a correct head but an Alex body. mc-heads resolves the nick
 * to the player's real Mojang texture — the same source the core uses for the
 * head avatar.
 */
export const SKINS_API = 'https://mc-heads.net'
