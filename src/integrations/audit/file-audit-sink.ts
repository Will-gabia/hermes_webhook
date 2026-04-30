import { appendFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { AuditRecord, AuditSink } from "../../domain/logger";
import { buildDatePath } from "../../utils/date-path";

export class FileAuditSink implements AuditSink {
  constructor(private readonly basePath: string) {}

  async write(record: AuditRecord): Promise<void> {
    const [year, month, day] = buildDatePath(record.received_at);
    const directory = join(this.basePath, year, month, day);
    const filePath = join(directory, `${record.event}.jsonl`);

    await mkdir(directory, { recursive: true });
    await appendFile(filePath, `${JSON.stringify(record)}\n`, "utf8");
  }
}
