---
"@allenyolk/pi-delete": patch
---

Batch mode now takes its whole session list from the running Pi's own picker instead of matching sessions itself: `ctrl+x` keeps the picker's matching sessions, their order and its highlighted row, a query edited anywhere in the string moves the cursor the way the host's own search box moves it, and a session the picker hides — such as one parented to itself — is neither listed nor marked by a select-all. Batch's own name, age and length filters still narrow the candidates first, and marks, scope and active-session protection are unchanged. A host whose list no longer answers with rows keeps the native picker and reports once.
