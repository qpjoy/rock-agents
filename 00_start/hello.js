// 第一个 Node.js 程序：买早餐。无需依赖、配置或网络。
const name = process.argv[2] || '同学'; // 命令中，文件名后面的第一个参数。
const price = 12;
const quantity = 2; // 试着改成 3，保存后重新运行。
const total = price * quantity;

console.log(`你好，${name}！`);
console.log(`每份早餐 ${price} 元，买 ${quantity} 份，一共 ${total} 元。`);
console.log('Node.js demo 运行成功。');
