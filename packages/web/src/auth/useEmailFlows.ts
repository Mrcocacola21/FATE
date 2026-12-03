import { useEffect, useState } from "react";
import { accountApi } from "../api/accountApi";

/** Whether this server sends account email (reset links, device codes); false until known. */
export function useEmailFlows(): boolean {
  const [enabled, setEnabled] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined") return;
    let live = true;
    void accountApi.emailFlows().then((value) => {
      if (live) setEnabled(value);
    });
    return () => {
      live = false;
    };
  }, []);
  return enabled;
}
