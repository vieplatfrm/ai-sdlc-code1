Feature: Health check
  The API reports that it is running.

  Scenario: The health endpoint answers
    When I send GET to "/health"
    Then the response status is 200
    And the response body has "status" equal to "ok"
    And the response header "content-type" contains "charset=utf-8"
