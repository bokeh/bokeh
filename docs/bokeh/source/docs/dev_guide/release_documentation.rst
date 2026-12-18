.. _maintainer_release_documentation:

Release documentation runbook
=============================

This runbook covers operating the release notes, migration guide, and PR note
command. Contributors should follow :ref:`release_notes_and_migration_guides`
for file formats, entry criteria, and command examples.

The workflows expect the credentials and deployment configuration below.
The documentation scripts do not provision accounts, secrets, environments,
or AWS roles. Configure these separately before enabling publication.

Components and ownership
------------------------

.. list-table::
   :header-rows: 1
   :widths: 25 45 30

   * - Component
     - Responsibility
     - Operator
   * - Repository sources
     - Exact-version fragments, summaries, and migration recipes under
       ``docs/bokeh/source/docs/releases/``
     - Contributors and reviewers
   * - Add PR release notes
     - Write supplied fragments to a PR branch using a service account
     - Repository administrator and maintainers
   * - Release - Build
     - Carry forward older release files, refresh metadata, create the release
       tag, and build the versioned docs with the release artifacts
     - Release managers
   * - Release - Deploy
     - Publish the built release, then invoke migration publication for a
       stable version
     - Release managers
   * - Bokeh migration guide
     - Build PR preview artifacts, or rebuild and publish the standalone guide
     - Maintainers with deployment access

The release-page assembler is
:bokeh-tree:`src/bokeh/sphinxext/_internal/bokeh_release_pages.py`.
Its Jinja templates are under
``src/bokeh/sphinxext/_internal/_templates/releases/``. The standalone builder
is :bokeh-tree:`docs/bokeh/scripts/build_migration.py`.

The main release notes live in the versioned docs site. Their landing page
shows the current major family, with older major families in the sidebar.
The standalone ``/migration-guide/`` has one page per minor series, such as
``/migration-guide/3.10/``, containing its patch-release guidance. Its sidebar
groups series by major family. Both views use the same repository sources.

Configure the PR note service account
-------------------------------------

Use one service account with write access to ``bokeh/bokeh``. A single token
serves all authorized command users. Individual maintainers do not need to
supply tokens with their commands.

Repository access and token scope are separate. Grant the service account the
**Write** repository role through the repository's collaborator or team access
settings. Then create the token while signed in as that account.

1. Sign in as the service account. In GitHub, open **Settings → Developer
   settings → Personal access tokens → Tokens (classic)** and generate a
   classic token with ``public_repo`` scope. Give it a descriptive name and
   an expiration suitable for the account's maintenance policy.
2. Using the repository administrator's normal GitHub CLI login, store that
   token as an Actions repository secret. The command prompts for its value:

   .. code-block:: sh

       gh secret set RELEASE_NOTES_TOKEN --repo bokeh/bokeh

3. Verify the secret name is present without reading or displaying its value:

   .. code-block:: sh

       gh secret list --repo bokeh/bokeh

The equivalent UI is **bokeh/bokeh → Settings → Secrets and variables →
Actions → New repository secret**. Use the exact name
``RELEASE_NOTES_TOKEN``. Do not put the token in a PR, workflow file, command
argument, or documentation example.

Use **Tokens (classic)** rather than the fine-grained token form's
**Account permissions** picker. Classic tokens have scope checkboxes:
``public_repo`` permits public-repository operations within the account's
existing access. There is no separate write selector on that form.

The classic token supports writing to contributors' public forks when
maintainer edits are allowed. The repository's ordinary ``GITHUB_TOKEN``
remains read-only in this workflow. ``RELEASE_NOTES_TOKEN`` is separate from
the existing release automation's ``GH_TOKEN`` and release GitHub App
credentials. Do not replace those credentials with the note bot's token.

The workflow and trusted helper code must be installed on the repository's
default branch before comment automation is available. The workflow explicitly
checks out that branch, not the PR's code. GitHub's ``issue_comment`` trigger
also requires the workflow on the default branch. See
`GitHub's workflow event reference <https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows>`_.

Command permissions and retries
^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^

The command accepts either the PR author acting on a branch in their own
personal fork, or a user with write, maintain, or admin access to
``bokeh/bokeh``. Commands targeting branches in ``bokeh/bokeh`` or someone
else's fork require that repository permission even when the commenter opened
the PR. An organization-owned fork does not qualify for the personal-fork
exception.

Fork PRs must enable **Allow edits from maintainers**. If it is disabled, the
bot posts an explanation and fails without committing. After enabling it,
edit and save the command comment or PR description, or post the command
again. Changing the checkbox alone does not trigger a retry.

Supplied sections replace their fragments, including intervening manual edits.
Omitted sections retain their files. Identical content creates no commit or
acknowledgement. Jobs retry rejected concurrent pushes up to three times.
Independent commands for the same file use last-successful-write-wins, which
can differ from posting order.

Rotate the credential before it expires by generating a replacement as the
service account, updating the same secret, and verifying a command on a test
PR. Revoke the old token after the replacement works.

See GitHub's instructions for
`personal access tokens <https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/managing-your-personal-access-tokens>`_
and `Actions secrets <https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-secrets>`_.

Configure standalone migration deployment
-----------------------------------------

The publishing source is currently ``branch-4.0``. It contains the guide for
all published release families. It is independent of the branch from which a
maintenance release ships.

.. list-table::
   :header-rows: 1
   :widths: 30 25 45

   * - Setting
     - Location
     - Required value or purpose
   * - ``ENABLE_MIGRATION_DOCS_PUBLISH``
     - Actions repository variable
     - Exactly ``true`` to enable the publishing job. Otherwise the job skips.
   * - ``publish-migration-docs``
     - Repository deployment environment
     - Configure its reviewers and deployment branch policy for the intended
       manual runs and callers on active release branches.
   * - ``AWS_MIGRATION_DOCS_ROLE_ARN``
     - Actions variable available to that environment
     - ARN of the AWS role used by the publishing job. It may be defined on
       the environment or repository.
   * - AWS OIDC trust
     - The role's IAM trust policy
     - Trust GitHub Actions for this repository and deployment environment.
   * - AWS deployment permissions
     - The role's IAM permissions policy
     - List and synchronize the guide's S3 prefix and invalidate its CDN paths.

Set repository variables under **Settings → Secrets and variables → Actions →
Variables**. Configure the deployment environment under **Settings →
Environments**. The enable variable must be a repository variable because the
job's condition is evaluated before entering the deployment environment.

The publishing job requests ``contents: read`` and ``id-token: write``.
The reusable workflow's caller grants those permissions too. AWS credentials
are obtained through OIDC, not a long-lived AWS access-key secret.
For a standard GitHub OIDC trust policy, constrain these claims:

.. code-block:: text

    token.actions.githubusercontent.com:aud = sts.amazonaws.com
    token.actions.githubusercontent.com:sub = repo:bokeh/bokeh:environment:publish-migration-docs

The environment-based subject is important for both manual runs and release
workflow calls. See `GitHub's AWS OIDC configuration guide
<https://docs.github.com/en/actions/how-tos/secure-your-work/security-harden-deployments/oidc-in-aws>`_.

Scope the role's S3 permissions to bucket ``docs.bokeh.org`` and prefix
``migration-guide/``. The sync needs to list the destination prefix and put
and delete its objects. Scope ``cloudfront:CreateInvalidation`` to distribution
``E2OC6Q27H5UQ63``. The workflow uses region ``us-east-1`` and invalidates
``/migration-guide*``. The command uses ``aws s3 sync --delete``, so the build
must contain the complete published guide, not just a corrected page.

These names and destinations are defined in
:bokeh-tree:`.github/workflows/bokeh-migration-docs.yml`. If the publishing
branch or infrastructure changes, update the workflow, its environment policy,
and this runbook together.

Existing release permissions
^^^^^^^^^^^^^^^^^^^^^^^^^^^^

The normal release workflows still require membership in Bokeh's
``release-manager`` team and their existing release environments and
credentials. This documentation feature does not replace that setup:

* Release - Build uses ``upload-deployment``, ``GH_TOKEN`` for GitHub lookups,
  ``GOOGLE_API_KEY``, ``CARTO_API_KEY``, and ``AWS_RELEASE_BUILD_ROLE_ARN``.
  Repository updates use the release GitHub App, configured through
  ``RELEASE_APP_ID`` and ``RELEASE_APP_PRIVATE_KEY``. Its contents-write token
  must satisfy the release branch's protection or ruleset bypass policy.
* Release - Deploy uses ``AWS_RELEASE_DEPLOY_ROLE_ARN`` to retrieve deployment
  assets and ``AWS_RELEASE_DOCS_ROLE_ARN`` in ``publish-docs`` for the main
  docs site. Conda, npm, and PyPI publication retain their own environments
  and credentials or trusted-publishing configuration.
* The note bot's service account needs to write PR branches and post replies.
  It does not need AWS permissions or release-branch protection bypass.

See :bokeh-tree:`.github/workflows/bokeh-release-build.yml` and
:bokeh-tree:`.github/workflows/bokeh-release-deploy.yml` for the complete
package-publishing configuration.

Prepare and preview a release
-----------------------------

Review entries in the exact-version directory before building the release.
Check summaries, categories, migration examples, and links against the release
candidate. Multi-PR guidance belongs in ``upgrade.rst`` or a migration topic,
not an oversized PR news bullet.

From a configured checkout in the project's locked Pixi environment:

.. code-block:: sh

    make -C docs/bokeh html migration serve SPHINXOPTS="-j auto -D bokeh_migration_preview=1"

The viewer serves ``/releases/`` and ``/migration-guide/``. The preview option
allows news to link to unreleased migration pages. Published dev and RC docs
omit those links until the corresponding guide is published. Stable release
docs include the new guide links before deployment because the guide is
published immediately after the stable release deploys.

PR checks validate fragment numbering and explicit migration targets.
The standalone migration workflow builds a preview artifact for PR changes
under the release-source or migration-source directories. Its deliberately
small path filter does not cover every helper or template change. For those
changes, run the local build explicitly. PR preview jobs do not assume the
AWS publishing role and do not publish their artifacts.

For an offline main-docs preview, sitemap lookup failures fall back to local
stable Git tags, then local release sources if tags are unavailable. The log
identifies the fallback and unverified publication status. To use a known
sitemap snapshot, set ``BOKEH_RELEASE_SITEMAP`` to that XML file. Release docs
builds and migration publishing require a valid sitemap and do not use the
automatic fallback.

Refresh GitHub metadata only when needed:

.. code-block:: sh

    python docs/bokeh/scripts/refresh_github_link_cards.py

The default fetches missing PRs and issues. ``--full`` refreshes existing
records as well. Commit the updated ``github-link-cards.json`` with the source
changes. Ordinary docs builds and browser hover cards make no GitHub API
lookups. Main-doc builds can still fetch the release sitemap.

Build, deploy, and publish a stable release
-------------------------------------------

1. Dispatch **Release - Build** on the appropriate ``branch-X.Y`` with the
   exact version ``X.Y.Z``. For example, after substituting the intended
   branch and version:

   .. code-block:: sh

       gh workflow run bokeh-release-build.yml --repo bokeh/bokeh --ref branch-X.Y -f version=X.Y.Z

2. The release tool checks the checkout and release metadata, creates
   ``staging-X.Y.Z``, and carries forward missing release sources and SRI
   manifests from older stable tags. Existing files, including empty or
   comment-only files, remain authoritative. It updates package versions,
   CHANGELOG, the new SRI manifest, missing GitHub metadata, and the switcher.
   Those updates are committed before the release tag is created.
3. The tool builds packages and the versioned main docs, then packs deployment
   assets. It uploads those assets and BokehJS CDN files. The workflow's
   repository-update step merges the staging branch into the release branch
   and pushes the branch and release tag using the release App token.
4. After the build workflow succeeds, dispatch **Release - Deploy** for the
   same version on the same release branch:

   .. code-block:: sh

       gh workflow run bokeh-release-deploy.yml --repo bokeh/bokeh --ref branch-X.Y -f version=X.Y.Z

5. Deploy validates publication credentials, retrieves the built deployment
   assets, and publishes the main docs and packages. Its ``finalize`` job
   verifies that those publication jobs succeeded.
6. For a stable release, ``publish-migration-guide`` then calls the reusable
   migration workflow with ``release_version=X.Y.Z``. The migration job checks
   out ``branch-4.0``, reads the published-version sitemap, and explicitly
   includes the just-deployed version even if the sitemap has not caught up.
   Missing release sources are read from fetched release tags in temporary
   staging. No automatic commit to the publishing branch is made by this job.
7. The guide is rebuilt as a complete site, synchronized to its S3 prefix,
   and invalidated in CloudFront. Confirm this job succeeded too: a green
   ``finalize`` job alone does not establish migration publication. With the
   enable variable unset, the migration job skips without blocking release
   finalization.

Dev and RC deployments skip step 6. Ordinary pushes do not publish the
standalone guide. Inspect the complete run in Actions or use
``gh run watch RUN_ID --repo bokeh/bokeh --exit-status``.

After deployment, verify the version's release notes and, where guidance
exists, its migration page, recipe anchors, and a news-to-migration link.
SRI links open raw JSON pinned
to a stable tag that contains the manifests, including historical manifests
that were not present in their own original release tags.

Publish a correction between releases
-------------------------------------

Land the correction on ``branch-4.0`` through the normal review process.
If its version is absent there, copy the files being corrected from the
release tag. The build will fill other missing files from that tag. Existing
repository files take precedence.

To withdraw published content, replace the file's contents with whitespace
or ordinary RST comments and keep the file. Such files contribute no entry,
references, headings, or migration links. Deleting a published file instead
allows it to be imported again. Current, unreleased entries can simply be
deleted in their PR.

Dispatch the standalone workflow on its publishing branch:

.. code-block:: sh

    gh workflow run bokeh-migration-docs.yml --repo bokeh/bokeh --ref branch-4.0

This manual workflow has no version input. It publishes only versions in the
sitemap, rebuilding the migration guide without a new package release or a
full main-docs rebuild. Select ``branch-4.0``: the current manual-publish
condition skips other branches. The publishing job rebuilds trusted sources
rather than deploying a PR preview artifact.

A migration correction appears immediately after this publication. Changes to
the versioned main release-note pages require the normal main-docs publishing
process and are not deployed by this standalone workflow.

Roll out to older active release branches
-----------------------------------------

New maintenance releases can be included from their tags, but their release
deploy workflows must invoke migration publication for that to happen
automatically. Updating only ``branch-4.0`` cannot change an older branch's
release workflow.

For each supported older branch:

1. Backport the release-source layout, assembler/templates, helper scripts,
   build configuration, and release-tool changes as a coherent set. Include
   the Pixi environments required by the workflows. Do not copy only the
   deployment YAML if that branch lacks its helper code or source layout.
2. Backport ``bokeh-migration-docs.yml`` with its reusable ``workflow_call``
   input, and the stable-only call after ``finalize`` in Release - Deploy.
   The call resolves the reusable workflow from that release branch. The
   publishing checkout inside it still uses ``branch-4.0``.
3. Allow the intended callers in the ``publish-migration-docs`` environment's
   deployment policy. Its OIDC environment subject remains the same.
4. Run the fragment checks and both docs builds on that branch. Confirm the
   release tag contains the version's release-source directory and SRI file.
5. For the first maintenance deployment, inspect the called migration job and
   verify that version's recipes are live without a new 4.x release.

Keep the comment bot's trusted workflow and helpers on the default branch.
Its branch-version inference reads the PR's base commit, so a base branch
still recording a stable version requires an explicit ``/release-notes X.Y.Z``
correction command or a development-version update before retrying.

Failure diagnosis and recovery
------------------------------

.. list-table::
   :header-rows: 1
   :widths: 30 70

   * - Symptom
     - Check or recovery
   * - No note-bot run
     - Confirm the workflow is on the default branch, the event is a description
       body edit or a newly created/edited command comment, and the command is
       outside fenced examples. Title edits and pushes do not trigger it.
   * - Note bot cannot push
     - Check token expiry, service-account write access, fork maintainer-edit
       permission, organization token policy, any required SSO authorization,
       and branch protection. Enable the checkbox and resubmit.
   * - Wrong category or missing hover card
     - Refresh missing GitHub records, or use ``--full`` if cached types,
       labels, or titles changed. Commit the cache and rebuild. A docs build
       does not refresh that metadata automatically.
   * - Migration publish job skipped
     - Check repository identity, the enable variable, the manual dispatch
       branch, and stable-versus-dev/RC conditions.
   * - Publishing waits for approval
     - Review the deployment requested for ``publish-migration-docs`` using
       that environment's configured protection rules.
   * - AWS role cannot be assumed
     - Check the role ARN, OIDC issuer/audience, environment subject, caller
       ``id-token: write`` permission, and environment deployment policy.
   * - Guide build fails on sitemap or tag lookup
     - Check the live sitemap and release tag. Publishing is strict. An
       explicit release version includes a new release, but does not bypass
       sitemap validation or a missing source/tag check.
   * - Guide publish failed after packages shipped
     - Correct the guide or deployment configuration, then manually dispatch
       only Bokeh migration guide. Do not redeploy every package just to retry
       the guide. For a just-shipped version, confirm the sitemap lists it
       before using the manual workflow, which has no version override.
   * - Correction appears to have been undone
     - Confirm the corrected file exists on ``branch-4.0``. A deleted file is
       eligible for re-import. Keep a comment-only file to withdraw an entry.

Retain workflow logs when diagnosing a failed publication. The manual guide
workflow also provides the recovery path after a publishing-branch correction
or a deployment-configuration fix. Repository settings and live credentials
must still be verified during rollout: a local build cannot establish that
the service-account token or AWS role works in Actions.
