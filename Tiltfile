if k8s_context() != 'kind-oath':
    fail('Use scripts/cluster-up.sh and the kind-oath context.')

# The database is named oath, so Tilt would hide that word in every log line.
secret_settings(disable_scrub=True)
docker_build('ghcr.io/bunkerlab-net/oath-demo', '.', only=['LICENSE', 'NOTICE', 'packages', 'demo', 'package.lock', 'workspace.blood'])
# The dependency command writes to charts/, so watching the whole chart would never settle.
for path in ['deploy/helm/oath-demo/Chart.yaml', 'deploy/helm/oath-demo/values.yaml', 'deploy/helm/oath-demo/templates', 'deploy/kind/values.yaml']:
    watch_file(path)
local(['helm', 'dependency', 'update', 'deploy/helm/oath-demo'])
# A server dry run reads the generated database password back from the cluster.
# Without `--is-upgrade`, Helm refuses objects that an earlier Tilt run left there.
objects = decode_yaml_stream(local(['helm', '--kube-context', 'kind-oath', 'template', 'oath-demo', 'deploy/helm/oath-demo',
                                    '--dry-run=server', '--is-upgrade', '--namespace', 'oath', '--values', 'deploy/kind/values.yaml']))
# The PostgreSQL subchart leaves the namespace to `helm install`, which Tilt doesn't use.
for object in objects:
    object['metadata'].setdefault('namespace', 'oath')
k8s_yaml(encode_yaml_stream(objects))
k8s_resource('oath-demo', resource_deps=['oath-demo-postgresql'])

local_resource('gateway', serve_cmd='kubectl --context kind-oath -n istio-system port-forward service/istio-ingressgateway 8080:80',
               links=['http://oath.localhost:8080'])
