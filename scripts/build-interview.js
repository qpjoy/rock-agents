import basics from "../docs/interview/basics.js";
import engineering from "../docs/interview/engineering.js";
import quality from "../docs/interview/quality.js";

const references = [
  [
    "ReAct 论文",
    "https://arxiv.org/abs/2210.03629"
  ],
  [
    "CodeAct 论文",
    "https://arxiv.org/abs/2402.01030"
  ],
  [
    "MCP 架构",
    "https://modelcontextprotocol.io/docs/learn/architecture"
  ],
  [
    "A2A 核心概念",
    "https://a2a-protocol.org/latest/topics/key-concepts/"
  ],
  [
    "DeepSeek 工具调用",
    "https://api-docs.deepseek.com/zh-cn/guides/tool_calls/"
  ],
  [
    "Android UI Automator",
    "https://developer.android.com/training/testing/other-components/ui-automator"
  ],
  [
    "Android 调试桥",
    "https://developer.android.com/studio/command-line/adb"
  ],
  [
    "OpenAI 评测实践",
    "https://developers.openai.com/api/docs/guides/evaluation-best-practices/"
  ]
];

// 源码在构建时截取。用唯一语句定位，让增删上文后行号也能跟着变化。
export function buildInterview(read, sources, byPage) {
  const questions = [basics, engineering, quality].flatMap((group, groupIndex) =>
    group.map(q => ({
      ...q, group: groupIndex,
      refs: (q.refs ?? []).map(i => references[i]),
      code: q.code.map(([file, page, marker, length, note]) => {
        if (!byPage.has(page) || !Object.hasOwn(sources, file)) throw Error('找不到原课或源码 '+page+' '+file);
        const lines = sources[file].split('\n');
        const indices = lines.flatMap((line, i) => line.includes(marker) ? [i] : []);
        const start = indices[0];
        if (indices.length !== 1 || start+length > lines.length)
          throw Error('请核对题目 '+q.id+' 的源码位置 '+file+' '+marker);
        return {file, page, note, line:start+1, excerpt:lines.slice(start, start+length)};
      }),
    }))
  );
  const json = JSON.stringify(questions).replace(/</g,'\\u003c');
  return read('docs/interview/template.html')
    .replace('/* CSS */', () => read('docs/interview/style.css'))
    .replace('/* QUESTIONS */', () => json)
    .replace('/* APP */', () => read('docs/interview/app.js'));
}
