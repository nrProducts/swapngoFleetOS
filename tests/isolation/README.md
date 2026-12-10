# Isolation tests

Cross-client access tests: each one signs in as one client and tries to read or
change another client's data through every route, query and storage path. Any
failure blocks the release.

Empty for now. The tests arrive with the tenancy PR, and every new module adds
its own from then on.
