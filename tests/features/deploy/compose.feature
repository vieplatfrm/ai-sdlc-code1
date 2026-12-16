Feature: Compose project of ShopLite
  The file src/deploy/compose.yaml defines the services of the demo host.
  The scenario needs Podman Compose. It is skipped when Podman Compose is not there.

  @REQ-01 @podman
  Scenario: Compose file defines the project
    When a person runs "podman compose -f src/deploy/compose.yaml config --services"
    Then the output lists exactly "proxy", "app" and "backup"
