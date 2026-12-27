import { MiniBM25 } from "../../../lib/bm25.js";

// 教学制度。条款号是引用的主键，门槛和制度原文共用一份数据。
const threshold = 3000;
const policies = [
  { id: "P1", keyword: "审批", topic: /审[批核]|批准|门槛|负责人|谁批|权限/,
    text: "采购总额满 " + threshold + " 元须部门负责人审批，低于该金额由组长审批。超出预算须先调整方案。" },
  { id: "P2", keyword: "发票", topic: /发票|报销|抬头|票据/,
    text: "报销需提交公司抬头的发票和验收单，两份材料缺一不可。" },
  { id: "P3", keyword: "验收", topic: /交货|验收|签收|入库/,
    text: "收货后由仓管员和领用人共同验收、签字，并登记入库。" },
];
const index = new MiniBM25();
index.addDocuments(policies.map(p => ({ pageContent: p.text, metadata: {id: p.id} })));

export function retrieve(query) {
  // 先限制问题范围，再按文本相关度排序。一个问题包含资料外的退货要求时保守拒答。
  if (/退货|退换|质保|保修|退款/.test(query)) return [];
  const topics = policies.filter(p => p.topic.test(query));
  const expanded = query + " " + topics.map(p => p.keyword).join(" ");
  return index.search(expanded).flatMap(([doc]) => {
    const policy = topics.find(p => p.id === doc.metadata.id);
    return policy ? [{id: policy.id, text: policy.text}] : [];
  });
}

export function reviewer(total) {
  if (total === 0) return "无需采购";
  return total >= threshold ? "部门负责人" : "组长";
}
