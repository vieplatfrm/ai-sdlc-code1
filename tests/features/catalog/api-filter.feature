Feature: Categories and filter over the JSON API

  @REQ-10
  Scenario: The shopper sees the categories that have products
    Given the category "Kitchen" has 3 products
    And the category "Garden" has 0 products
    When the shopper opens the category list
    Then the shopper can choose the category "Kitchen"
    And the shopper cannot choose the category "Garden"

  @REQ-11
  Scenario: The shopper filters by one category
    Given the products "Blue mug" and "Pan" have the category "Kitchen"
    And the product "Rake" has the category "Garden"
    When the shopper filters the list by "Kitchen"
    Then the shopper sees "Blue mug" and "Pan"
    And the shopper does not see "Rake"

  @REQ-15
  Scenario: The shopper filters by a category that does not exist
    Given the catalog has no category "Toys"
    When the shopper filters the list by "Toys"
    Then the response status is 200
    And the shopper sees an empty list
    And the shopper sees the message "No products in this category"
