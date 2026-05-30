"""
call_deepseek.py
================
Sends the reconciliation prompt to DeepSeek V3 via API
and saves the generated app.py to your folder.

HOW TO RUN:
  1. Put your API key in line: API_KEY = "sk-your-key-here"
  2. Make sure reconciliation_prompt.txt is in the same folder as this script
  3. Run:  python call_deepseek.py
  4. It will save the output as:  app.py
"""

from openai import OpenAI

# ── YOUR API KEY HERE ──────────────────────────────────────────────────────
API_KEY = "sk-b447bcf8ebf7432e87ac97a8e342bd21"   # <-- paste your DeepSeek key here
# ──────────────────────────────────────────────────────────────────────────

PROMPT_FILE = "reconciliation_prompt.txt"   # must be in same folder
OUTPUT_FILE = "app.py"

# DeepSeek's API base URL (same format as OpenAI, different base URL)
client = OpenAI(
    api_key=API_KEY,
    base_url="https://api.deepseek.com"
)

# ── Read the prompt file ───────────────────────────────────────────────────
with open(PROMPT_FILE, "r", encoding="utf-8") as f:
    system_prompt = f.read()

# ── Two messages: system prompt + follow-up instruction ───────────────────
messages = [
    {
        "role": "system",
        "content": system_prompt
    },
    {
        "role": "user",
        "content": (
            "Now write the complete app.py. "
            "Do not explain, do not summarise, do not ask clarifying questions. "
            "Write the full working code from top to bottom in one single code block. "
            "Start with imports. End with the Streamlit main() call."
        )
    }
]

print("Sending prompt to DeepSeek V3...")
print("This may take 1-3 minutes for a full code generation. Please wait.\n")

# ── Call the API ───────────────────────────────────────────────────────────
response = client.chat.completions.create(
    model="deepseek-chat",      # deepseek-chat = DeepSeek V3
    messages=messages,
    max_tokens=8000,            # enough for a full script
    temperature=0.0,            # 0 = deterministic, best for code
    stream=False
)

# ── Extract the code ───────────────────────────────────────────────────────
raw_output = response.choices[0].message.content

# Strip markdown code fences if DeepSeek wraps in ```python ... ```
code = raw_output
if "```python" in code:
    code = code.split("```python")[1].split("```")[0].strip()
elif "```" in code:
    code = code.split("```")[1].split("```")[0].strip()

# ── Save to app.py ─────────────────────────────────────────────────────────
with open(OUTPUT_FILE, "w", encoding="utf-8") as f:
    f.write(code)

# ── Print usage stats (so you know how many tokens were used) ─────────────
usage = response.usage
print(f"Done.")
print(f"Tokens used  →  input: {usage.prompt_tokens}  |  output: {usage.completion_tokens}  |  total: {usage.total_tokens}")
print(f"Estimated cost  →  ~${(usage.prompt_tokens * 0.00000027) + (usage.completion_tokens * 0.0000011):.4f}")
print(f"\nCode saved to: {OUTPUT_FILE}")
print("Now run:  streamlit run app.py")
