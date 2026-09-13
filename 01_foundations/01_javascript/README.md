# 01.1 · 用 JavaScript 表达一件小事

先修：[安装 Node.js 并跑通早餐程序](../../00_start/README.md)。这一课离线运行，不需要任何框架或模型。

## 给数据起名字

`const` 像给盒子贴标签，后面通过标签找到数据。`'豆浆'` 是字符串，`6` 是数字。`const` 表示不能把这个名字重新绑定到另一个值，不代表对象内部不能修改。

```js
const item = { name: '豆浆', price: 6 };
const quantity = 2;
console.log(item.price * quantity);
```

对象 `{}` 把相关字段放在一起；点号读取字段。数组 `[]` 存一组东西，例如购物车。先预测输出是 `12`，再运行验证。

## 把步骤写成函数

函数像收银台：输入购物车，输出总价。`return` 把结果交给调用者，`console.log` 则把文字展示给人，二者不能互相替代。

```bash
node 01_foundations/01_javascript/main.js
```

程序输出总价 `18 元`，然后显示预算足够。打开 [main.js](main.js)，逐个找到商品列表、求和函数、判断条件与输出。`for...of` 表示逐项处理；`if` 表示只有条件成立才执行这个分支。

## 等待、请求与 JSON

`await` 像等收银员找零：等这一步有了结果再继续。等待的通常是 Promise，它可能成功，也可能失败；`try/catch` 处理失败。它不等于启动一个新线程。

JSON 是传数据的文本格式，例如 `{"name":"豆浆","price":6}`。JavaScript 对象是程序中的数据；JSON 是便于传递的文字。`JSON.stringify` 把对象变成 JSON，`JSON.parse` 把 JSON 还原成数据。HTTP 请求是通过网络把数据交给一个地址，响应是那个服务返回的数据。

本课用已完成的 Promise 体验语法，没有 HTTP 请求。下一课才展示网络边界。

## 修改与验收

运行 `node 01_foundations/01_javascript/main.js --over-budget`，预算会从 `20` 变成 `10`，应输出“预算不够”，总价仍是 `18 元`。`process.argv.includes` 只是检查命令中有没有这个选项。再把源码中豆浆数量改成 `3`，总价应变成 `24 元`。能解释输入、计算和输出各在哪一行，就完成了本课。熟悉 Node.js 的读者可直接检查这些结果后跳转。

下一课：[提示词与模型请求](../02_prompt/README.md)。
