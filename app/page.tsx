import { readFileSync } from "node:fs";
import path from "node:path";
import LegacyScripts from "./components/LegacyScripts";

function getStaticAppHtml() {
  const filePath = path.join(process.cwd(), "app", "static", "vide-tasks.html");
  const file = readFileSync(filePath, "utf8");
  const body = file.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] || "";
  return body.replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "");
}

export default function Home() {
  return (
    <>
      <div dangerouslySetInnerHTML={{ __html: getStaticAppHtml() }} />
      <LegacyScripts />
    </>
  );
}
