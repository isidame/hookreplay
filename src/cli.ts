import process from "node:process";
import { pathToFileURL } from "node:url";
import { EventFormatError, loadEventLog } from "./events.ts";
import { describeSchedule, replayEvents } from "./replay.ts";

export interface CliOptions {
  file: string;
  target: string;
  secretEnv: string;
  speed: number;
  retries: number;
  dryRun: boolean;
  help: boolean;
}

export const USAGE = [
  "usage: hookreplay <events.jsonl> [options]",
  "",
  "options:",
  "  --target <url>       endpoint base url (default http://127.0.0.1:8080)",
  "  --secret-env <name>  environment variable holding the HMAC secret",
  "  --speed <factor>     divide event offsets by this factor (default 1)",
  "  --retries <count>    extra attempts per event on 5xx (default 2)",
  "  --dry-run            print the schedule and send nothing",
  "  --help               print this message",
].join("\n");

function positiveNumber(raw: string, flag: string): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`${flag} expects a positive number, received "${raw}"`);
  }
  return value;
}

function nonNegativeInteger(raw: string, flag: string): number {
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${flag} expects a non-negative integer, received "${raw}"`);
  }
  return value;
}

export function parseCli(argv: string[]): CliOptions {
  const options: CliOptions = {
    file: "",
    target: "http://127.0.0.1:8080",
    secretEnv: "HOOK_SECRET",
    speed: 1,
    retries: 2,
    dryRun: false,
    help: false,
  };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    const takeValue = (): string => {
      index += 1;
      const raw = argv[index];
      if (raw === undefined) {
        throw new Error(`${arg} requires a value`);
      }
      return raw;
    };
    if (arg === "--target") {
      options.target = takeValue();
    } else if (arg === "--secret-env") {
      options.secretEnv = takeValue();
    } else if (arg === "--speed") {
      options.speed = positiveNumber(takeValue(), "--speed");
    } else if (arg === "--retries") {
      options.retries = nonNegativeInteger(takeValue(), "--retries");
    } else if (arg === "--dry-run") {
      options.dryRun = true;
    } else if (arg === "--help" || arg === "-h") {
      options.help = true;
    } else if (arg.startsWith("-")) {
      throw new Error(`unknown flag ${arg}`);
    } else if (options.file === "") {
      options.file = arg;
    } else {
      throw new Error(`unexpected argument ${arg}`);
    }
  }
  return options;
}

export function resolveSecret(name: string, env: Record<string, string | undefined>): string {
  const secret = env[name];
  if (secret === undefined || secret.length === 0) {
    throw new Error(`environment variable ${name} is unset or empty`);
  }
  return secret;
}

export async function run(
  argv: string[],
  env: Record<string, string | undefined> = process.env,
): Promise<number> {
  let options: CliOptions;
  try {
    options = parseCli(argv);
  } catch (error) {
    console.error((error as Error).message);
    console.error(USAGE);
    return 2;
  }
  if (options.help) {
    console.log(USAGE);
    return 0;
  }
  if (options.file === "") {
    console.error(USAGE);
    return 2;
  }
  try {
    const secret = resolveSecret(options.secretEnv, env);
    const events = loadEventLog(options.file);
    if (options.dryRun) {
      for (const line of describeSchedule(events, options.speed)) {
        console.log(line);
      }
    }
    const results = await replayEvents(events, {
      target: options.target,
      secret,
      speed: options.speed,
      retries: options.retries,
      dryRun: options.dryRun,
    });
    let failed = 0;
    for (const result of results) {
      if (!result.skipped && (result.status === null || result.status >= 300)) {
        failed += 1;
      }
      const label = result.skipped
        ? "skip"
        : result.status === null
          ? "error"
          : String(result.status);
      console.log(`${result.id}\t${label}\tattempts=${result.attempts}`);
    }
    return failed === 0 ? 0 : 1;
  } catch (error) {
    if (error instanceof EventFormatError) {
      console.error(`event log: ${error.message}`);
      return 2;
    }
    console.error((error as Error).message);
    return 1;
  }
}

const entry = process.argv[1];
if (entry !== undefined && import.meta.url === pathToFileURL(entry).href) {
  run(process.argv.slice(2)).then((code) => {
    process.exitCode = code;
  });
}
