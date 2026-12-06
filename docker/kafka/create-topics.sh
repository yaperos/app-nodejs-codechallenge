#!/bin/sh
# Creates the Kafka topics. Topic auto-creation is disabled on the broker, so every
# topic is declared here with an explicit partition count.
#
# Keep in sync with packages/event-contracts/src/topics.ts.
set -eu

BOOTSTRAP_SERVER="${BOOTSTRAP_SERVER:-kafka:29092}"
REPLICATION_FACTOR=1
# Partitions of the main topics (the upper bound of parallel consumers). Existing topics are
# not altered (--if-not-exists); adding partitions later would move keys to other partitions.
PARTITIONS="${KAFKA_TOPIC_PARTITIONS:-3}"
DLQ_PARTITIONS=1

create_topic() {
  topic="$1"
  partitions="$2"
  /opt/kafka/bin/kafka-topics.sh \
    --bootstrap-server "$BOOTSTRAP_SERVER" \
    --create --if-not-exists \
    --topic "$topic" \
    --partitions "$partitions" \
    --replication-factor "$REPLICATION_FACTOR"
}

create_topic transaction.created "$PARTITIONS"
create_topic anti-fraud.transaction-evaluated "$PARTITIONS"
create_topic transaction.created.dlq "$DLQ_PARTITIONS"
create_topic anti-fraud.transaction-evaluated.dlq "$DLQ_PARTITIONS"

echo "Kafka topics ready"
