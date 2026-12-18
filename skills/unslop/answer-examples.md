# Good and bad answer examples

Bad: "This pull request introduces a comprehensive refactoring that generalizes the order-reference validation logic across multiple ERP systems, ensuring broader coverage."
Good: "The PR makes a Coupa-only test check work on SAP and JSON too. That's basically it."

Bad: "Let me walk you through the architecture of the change, starting with the foundational abstractions."
Good: "It pulls one 18-line checker into a shared file, then each harness feeds it its own data."

Bad: "There are several important considerations to keep in mind when evaluating this approach."
Good: "Two things I'd flag, neither blocking."

Bad: "The function serves as a mechanism that facilitates the retrieval of invoice line references."
Good: "The function reads the invoice's line references."

Bad: "Great question! This is a really interesting problem to dig into."
Good: "Short answer: yes, but the SAP path behaves differently."

Bad: "In order to resolve this issue, it is important to note that you must first re-authenticate."
Good: "Re-auth first, then it works."

Bad: "The change enhances maintainability by leveraging a unified validation primitive."
Good: "One checker instead of two copies, so a fix lands in one place."

Bad: "This could potentially possibly be argued to introduce a minor risk in certain edge cases."
Good: "One risk: the in-process harness throws on SAP."

Bad: "The test suite validates numerous scenarios across a diverse range of source systems."
Good: "The tests cover Coupa, SAP, and JSON."

Bad: "Here is a comprehensive breakdown of everything the PR touches, organized by category."
Good: "It renames a field in five configs and updates the README. The rest is the shared checker."

Bad: "The results are in and I'm pleased to report that all tests are passing successfully."
Good: "Tests pass."

Bad: "It is worth noting that the deployment process involves multiple interdependent steps."
Good: "Deploy is a few steps and they depend on each other. Here's the order."

Bad: "This elegant solution showcases a clean separation of concerns."
Good: "The read logic and the compare logic are split. Fine by me."

Bad: "After careful consideration of the various tradeoffs, my recommendation would be to approve."
Good: "I'd approve. Low risk, test-only."

Bad: "The bug manifests as a result of an incorrect assumption regarding the ordering of asynchronous operations."
Good: "The bug: two async calls run out of order."

