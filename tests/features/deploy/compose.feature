Feature: Compose project of ShopLite
  The file src/deploy/compose.yaml defines the services of the demo host.
  The scenario needs Docker. It is skipped when Docker is not there.

  @REQ-01 @docker
  Scenario: Compose file defines the project
    When a person runs "docker compose -f src/deploy/compose.yaml config --services"
    Then the output lists exactly "proxy", "app" and "backup"
