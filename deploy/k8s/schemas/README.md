# Kubernetes schemas

What Kubernetes 1.30.4 accepts, for the kinds UEP deploys. The tests and the
image build check the manifests against them with kubeconform. They are kept
here because GitHub's machines are often refused when they download them.

From https://github.com/yannh/kubernetes-json-schema (Apache-2.0), folder
`v1.30.4-standalone-strict`, only without line breaks. For another version of
Kubernetes, or a new kind, download its file into a folder of that version; a
missing file is still downloaded.
