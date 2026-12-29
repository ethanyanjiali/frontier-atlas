#!/bin/sh
# Explicit, one-time local setup. No network access is needed at inference.
set -eu
umask 077
root="${1:-$HOME/Library/Application Support/frontier-atlas}/models/e5-small-v1"
mkdir -p "$root"
cd "$root"
base='https://huggingface.co/Xenova/multilingual-e5-small/resolve/761b726dd34fb83930e26aab4e9ac3899aa1fa78'
download() {
  if [ -f "$2" ] && echo "$3  $2" | shasum -a 256 -c - >/dev/null; then return; fi
  curl --proto '=https' --proto-redir '=https' -fsSL --retry 2 --max-time 360 "$base/$1" -o "$2.part"
  echo "$3  $2.part" | shasum -a 256 -c -
  mv "$2.part" "$2"
}
download tokenizer.json tokenizer.json 0b44a9d7b51c3c62626640cda0e2c2f70fdacdc25bbbd68038369d14ebdf4c39
download onnx/model_quantized.onnx model.onnx f80102d3f2a1229f387d3c81909990d8945513e347b0eab049f7de3c6f98c193
if [ ! -x runtime/bin/python ]; then uv venv --python 3.12 runtime; fi
uv pip install --only-binary :all: --python runtime/bin/python 'numpy==2.2.6' 'onnxruntime==1.22.1' 'tokenizers==0.21.4'
runtime/bin/python -I -c "from tokenizers import Tokenizer; import onnxruntime as ort; Tokenizer.from_file('tokenizer.json'); print([v.name for v in ort.InferenceSession('model.onnx',providers=['CPUExecutionProvider']).get_inputs()])"
echo '761b726dd34fb83930e26aab4e9ac3899aa1fa78' > ready
