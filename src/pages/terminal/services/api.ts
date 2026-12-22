import { invoke } from "@/libs/tauri/tauri-core";
import type { Channel } from "@/libs/tauri/tauri-core";
import type { Activity, Output } from "../types/terminal.types";

const terminalApi = {
  open: (args: { path: string; cols: number; rows: number; output: Channel<Output> }): Promise<number> => invoke("terminal_open", args),
  write: (args: { id: number; data: string }): Promise<void> => invoke("terminal_write", args),
  resize: (args: { id: number; cols: number; rows: number }): Promise<void> => invoke("terminal_resize", args),
  close: (args: { id: number; confirmed: boolean }): Promise<void> => invoke("terminal_close", args),
  activity: (args: { path: string }): Promise<Activity[]> => invoke("repository_activity", args),
};

export default terminalApi;
