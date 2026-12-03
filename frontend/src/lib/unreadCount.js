// UEP-37: how many updates are newer than the last time the bell was opened.
export const unreadCount = (items, seen) => items.filter((i) => !seen || i.at > seen).length
