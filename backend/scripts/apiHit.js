// apiHit.js  ->  node apiHit.js
const BASE_URL = process.env.BASE_URL || "http://localhost:8080/api";

const paths = ["/product", "/trans", "/user"];
const ids = [1, 2, 3];
const methods = ["GET", "POST", "PUT", "DELETE"];

for (const path of paths) {
  console.log(`\n=== ${path} ===`);
  for (const id of ids) {
    for (const method of methods) {
      const url = `${BASE_URL}${path}/${id}`;
      try {
        const res = await fetch(url, { method });
        console.log(
          `${res.ok ? "✅" : "❌"} ${method.padEnd(6)} ${url} -> ${res.status}`,
        );
      } catch (err) {
        console.log(`💥 ${method.padEnd(6)} ${url} -> ${err.message}`);
      }
    }
  }
}
