# Third-party notices

`dsh-composer-ghost-text` is an independent, lightweight plugin. In version
0.5.0 its local history-prefix completion and ArrowRight word-by-word
acceptance were designed after studying `dsh-suggest-ghost` below. In version
0.8.0 its prompt-optimizer button placement, compare-before-adopt flow, and
bounded rewrite-prompt approach were designed after studying `dsh-better-input`
below. Learned behaviour in both cases is an adapted rewrite for this plugin's
overlay architecture, not a bundled copy of either project.

From version 0.10.0 onward (including 0.11.x and 0.12.0), the structure and
wording of the empty-composer prediction prompt were informed by the publicly
visible fallback prompt for Codex's prompt suggestions in OpenAI Codex PR
#47911 (<https://github.com/openai/codex/pull/47911>, Apache-2.0). Version
0.11.0 extends the earlier-turn digest with short assistant outcomes and adds a
content-free writing-length hint. Version 0.12.0 adds an independently written
semantic-compression prompt for condensing earlier turns; that prompt is not
derived from Codex. The prediction prompt in this plugin was rewritten for
DeepSeek Harness and its context limits; no Codex code is included.

## dsh-suggest-ghost

- Project: <https://github.com/dsh-plugin-collection/dsh-suggest-ghost>
- Version reviewed: 0.15.0 (`6adc23a20ffbb1e12057b97358bcaa005c203c9c`)
- Author: wujue
- License: MIT (reproduced below)

```text
MIT License

Copyright (c) 2026 wujue

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## dsh-better-input

- Project: <https://github.com/DIAG5/dsh-better-input>
- Version reviewed: 0.2.6 (`c81673478bf488bbffcc61339adfa1b23a6a499f`)
- Author: dsh-better-input contributors
- License: MIT (reproduced below)

The prompt-optimization button and compare-and-adopt dialog in version 0.8.0
were designed after studying this project's interaction model; the host route,
prompt construction, overlay integration, and dialog were independently
implemented for `dsh-composer-ghost-text`.

```text
MIT License

Copyright (c) 2026 dsh-better-input contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
