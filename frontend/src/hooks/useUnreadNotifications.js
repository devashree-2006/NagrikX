import { useState, useEffect, useCallback } from "react";
import API from "../api/axios";

export function useUnreadNotifications() {
  const [unreadCount, setUnreadCount] = useState(0);

  const refreshUnread = useCallback(async () => {
    try {
      const res = await API.get("/notifications/unread-count");
      setUnreadCount(res.data?.unreadCount || 0);
    } catch {
      // Ignore background poll errors
    }
  }, []);

  useEffect(() => {
    const initial = setTimeout(() => {
      refreshUnread();
    }, 0);

    const interval = setInterval(refreshUnread, 60000);
    const handleSync = () => refreshUnread();
    window.addEventListener("nagrikx:notifications-updated", handleSync);

    return () => {
      clearTimeout(initial);
      clearInterval(interval);
      window.removeEventListener("nagrikx:notifications-updated", handleSync);
    };
  }, [refreshUnread]);

  return { unreadCount, setUnreadCount, refreshUnread };
}
