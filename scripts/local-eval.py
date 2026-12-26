"""Loopback-only MiniLM adapter for the portfolio benchmark. No API credentials."""
import hashlib
import json
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import numpy as np
import onnxruntime as ort
from tokenizers import Tokenizer

root = Path(sys.argv[1])
weights = root / "verified.onnx"
if hashlib.sha256(weights.read_bytes()).hexdigest() != "783fea82d71a58179b830a4dbd2d58447e640609e98eedf9ffa12622d375a672":
    raise ValueError("Unexpected MiniLM revision")
if hashlib.sha256((root / "tokenizer.json").read_bytes()).hexdigest() != "2c3387be76557bd40970cec13153b3bbf80407865484b209e655e5e4729076b8":
    raise ValueError("Unexpected tokenizer revision")
model = ort.InferenceSession(str(weights), providers=["CPUExecutionProvider"])
tokenizer = Tokenizer.from_file(str(root / "tokenizer.json"))
tokenizer.enable_truncation(max_length=128)


def embed(text):
    ids = np.array([tokenizer.encode(text).ids], dtype=np.int64)
    inputs = dict(input_ids=ids, attention_mask=np.ones_like(ids), token_type_ids=np.zeros_like(ids))
    # Process one at a time to keep dynamic quantization independent of batch composition.
    hidden = model.run(None, {k.name: inputs[k.name] for k in model.get_inputs()})[0]
    vector = hidden[0, :, :256].mean(axis=0)
    return (vector / np.linalg.norm(vector)).tolist(), ids.size


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/health":
            return self.send_error(404)
        self.send_response(200)
        self.end_headers()


    def do_POST(self):
        if self.path != "/v1/embeddings":
            return self.send_error(404)
        request = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        texts = request["input"]
        items, count = [], 0
        for index, text in enumerate([texts] if isinstance(texts, str) else texts):
            vector, length = embed(text)
            items.append(dict(object="embedding", index=index, embedding=vector))
            count += length
        response = dict(object="list", data=items, model=request["model"],
                        usage=dict(prompt_tokens=count, total_tokens=count))
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.end_headers()
        self.wfile.write(json.dumps(response).encode())


HTTPServer(("127.0.0.1", 39118), Handler).serve_forever()
