// Pull to refresh: the spinner shows for a pull only, not for the refreshes
// the app makes by itself. Tied to those, an iPhone showed the spinner over an
// empty band whenever a screen opened.
import { useState } from "react";

export function usePullRefresh(refresh: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = async () => {
    setRefreshing(true);
    try { await refresh(); } catch { /* the screen shows its own error */ } finally { setRefreshing(false); }
  };
  return { refreshing, onRefresh };
}
