api_addr     = "http://openbao:8200"
cluster_addr = "http://127.0.0.1:8201"
storage "raft" {
  path    = "/openbao/file"
  node_id = "openbao"
}
seal "static" {
  current_key_id = "local"
  current_key    = "file:///openbao/file/seal.key"
}
listener "tcp" {
  address     = "0.0.0.0:8200"
  tls_disable = true
}
